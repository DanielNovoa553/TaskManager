package repository

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/feature/dynamodb/attributevalue"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb/types"

	"taskmanager/service/internal/task"
)

// DynamoDBTaskRepository implementa TaskRepository sobre una tabla DynamoDB
// con partition key userId y sort key id (UUIDv7).
//
// PATTERN: Repository
type DynamoDBTaskRepository struct {
	client    *dynamodb.Client
	tableName string
}

// Compila la implementación DynamoDB contra la interfaz del repositorio.
var _ TaskRepository = (*DynamoDBTaskRepository)(nil)

// NewDynamoDBTaskRepository crea un repositorio respaldado por DynamoDB.
//
// Recibe el cliente de DynamoDB y el nombre de la tabla. Devuelve el
// repositorio listo para usarse.
func NewDynamoDBTaskRepository(client *dynamodb.Client, tableName string) *DynamoDBTaskRepository {
	return &DynamoDBTaskRepository{client: client, tableName: tableName}
}

// List consulta las tareas del usuario en orden descendente de id.
//
// Recibe el contexto, el userId, el límite de la página y el id del cursor
// (vacío para la primera página). Pide limit+1 elementos para saber si hay
// página siguiente sin devolver una página vacía de más. Devuelve las tareas,
// el id de la última tarea devuelta si hay más páginas, o un error de DynamoDB.
func (r *DynamoDBTaskRepository) List(ctx context.Context, userID string, limit int, cursorID string) ([]task.Task, string, error) {
	input := &dynamodb.QueryInput{
		TableName:              aws.String(r.tableName),
		KeyConditionExpression: aws.String("#userId = :userId"),
		ExpressionAttributeNames: map[string]string{
			"#userId": "userId",
		},
		ExpressionAttributeValues: map[string]types.AttributeValue{
			":userId": &types.AttributeValueMemberS{Value: userID},
		},
		ScanIndexForward: aws.Bool(false),
		Limit:            aws.Int32(int32(limit + 1)),
	}
	if cursorID != "" {
		input.ExclusiveStartKey = map[string]types.AttributeValue{
			"userId": &types.AttributeValueMemberS{Value: userID},
			"id":     &types.AttributeValueMemberS{Value: cursorID},
		}
	}

	output, err := r.client.Query(ctx, input)
	if err != nil {
		return nil, "", fmt.Errorf("consultar tareas: %w", err)
	}

	items := make([]task.Task, 0, len(output.Items))
	for _, item := range output.Items {
		var current task.Task
		if err := attributevalue.UnmarshalMap(item, &current); err != nil {
			return nil, "", fmt.Errorf("decodificar tarea: %w", err)
		}
		items = append(items, current)
	}

	nextID := ""
	if len(items) > limit {
		items = items[:limit]
		nextID = items[limit-1].ID
	}
	return items, nextID, nil
}

// Create guarda una tarea nueva del usuario en DynamoDB.
//
// Recibe el contexto, el userId y la tarea. Devuelve un error si falla la
// serialización o la escritura en DynamoDB.
func (r *DynamoDBTaskRepository) Create(ctx context.Context, userID string, taskItem task.Task) error {
	item, err := attributevalue.MarshalMap(taskItem)
	if err != nil {
		return fmt.Errorf("serializar tarea: %w", err)
	}
	item["userId"] = &types.AttributeValueMemberS{Value: userID}

	_, err = r.client.PutItem(ctx, &dynamodb.PutItemInput{
		TableName: aws.String(r.tableName),
		Item:      item,
	})
	if err != nil {
		return fmt.Errorf("guardar tarea: %w", err)
	}
	return nil
}

// Update aplica un parche a una tarea existente del usuario.
//
// Recibe el contexto, el userId, el id y el parche. Usa una condición de
// existencia sobre la clave completa para no crear tareas fantasma ni cruzar
// usuarios. Devuelve la tarea actualizada, task.ErrNotFound si la condición no
// se cumple, o un error de DynamoDB.
func (r *DynamoDBTaskRepository) Update(ctx context.Context, userID, id string, patch task.TaskPatch) (task.Task, error) {
	updateExpression, names, values, err := buildUpdateExpression(patch)
	if err != nil {
		return task.Task{}, err
	}
	names["#userId"] = "userId"
	names["#id"] = "id"

	output, err := r.client.UpdateItem(ctx, &dynamodb.UpdateItemInput{
		TableName: aws.String(r.tableName),
		Key: map[string]types.AttributeValue{
			"userId": &types.AttributeValueMemberS{Value: userID},
			"id":     &types.AttributeValueMemberS{Value: id},
		},
		UpdateExpression:          aws.String(updateExpression),
		ConditionExpression:       aws.String("attribute_exists(#userId) AND attribute_exists(#id)"),
		ExpressionAttributeNames:  names,
		ExpressionAttributeValues: values,
		ReturnValues:              types.ReturnValueAllNew,
	})
	if err != nil {
		var conditionalErr *types.ConditionalCheckFailedException
		if errors.As(err, &conditionalErr) {
			return task.Task{}, task.ErrNotFound
		}
		return task.Task{}, fmt.Errorf("actualizar tarea: %w", err)
	}

	var updated task.Task
	if err := attributevalue.UnmarshalMap(output.Attributes, &updated); err != nil {
		return task.Task{}, fmt.Errorf("decodificar tarea actualizada: %w", err)
	}
	return updated, nil
}

// Delete elimina una tarea existente del usuario.
//
// Recibe el contexto, el userId y el id. Usa una condición de existencia sobre
// la clave completa. Devuelve nil si la eliminó, task.ErrNotFound si no existía
// para ese usuario, o un error de DynamoDB.
func (r *DynamoDBTaskRepository) Delete(ctx context.Context, userID, id string) error {
	_, err := r.client.DeleteItem(ctx, &dynamodb.DeleteItemInput{
		TableName: aws.String(r.tableName),
		Key: map[string]types.AttributeValue{
			"userId": &types.AttributeValueMemberS{Value: userID},
			"id":     &types.AttributeValueMemberS{Value: id},
		},
		ConditionExpression: aws.String("attribute_exists(#userId) AND attribute_exists(#id)"),
		ExpressionAttributeNames: map[string]string{
			"#userId": "userId",
			"#id":     "id",
		},
	})
	if err != nil {
		var conditionalErr *types.ConditionalCheckFailedException
		if errors.As(err, &conditionalErr) {
			return task.ErrNotFound
		}
		return fmt.Errorf("eliminar tarea: %w", err)
	}
	return nil
}

// buildUpdateExpression arma la expresión SET y sus alias/valores a partir de
// los campos presentes en el parche.
//
// Recibe el parche. Devuelve la expresión UpdateExpression, los nombres y
// valores de atributos, o un error si el parche no contiene campos.
func buildUpdateExpression(patch task.TaskPatch) (string, map[string]string, map[string]types.AttributeValue, error) {
	names := make(map[string]string)
	values := make(map[string]types.AttributeValue)
	sets := make([]string, 0, 3)

	if patch.Title != nil {
		names["#title"] = "title"
		values[":title"] = &types.AttributeValueMemberS{Value: *patch.Title}
		sets = append(sets, "#title = :title")
	}
	if patch.Description != nil {
		names["#description"] = "description"
		values[":description"] = &types.AttributeValueMemberS{Value: *patch.Description}
		sets = append(sets, "#description = :description")
	}
	if patch.Completed != nil {
		names["#completed"] = "completed"
		values[":completed"] = &types.AttributeValueMemberBOOL{Value: *patch.Completed}
		sets = append(sets, "#completed = :completed")
	}
	if len(sets) == 0 {
		return "", nil, nil, fmt.Errorf("el parche no contiene campos para actualizar")
	}
	return "SET " + strings.Join(sets, ", "), names, values, nil
}
