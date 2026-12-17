package repository

import (
	"testing"

	"github.com/aws/aws-sdk-go-v2/service/dynamodb/types"

	"taskmanager/service/internal/task"
)

// TestBuildUpdateExpression comprueba que la expresión SET incluya solo los
// campos presentes en el parche, con alias y tipos DynamoDB correctos.
func TestBuildUpdateExpression(t *testing.T) {
	title := "Título nuevo"
	description := "Descripción nueva"
	completed := true

	t.Run("todos los campos", func(t *testing.T) {
		expr, names, values, err := buildUpdateExpression(task.TaskPatch{
			Title:       &title,
			Description: &description,
			Completed:   &completed,
		})
		if err != nil {
			t.Fatalf("error inesperado: %v", err)
		}
		want := "SET #title = :title, #description = :description, #completed = :completed"
		if expr != want {
			t.Fatalf("expresión = %q, se esperaba %q", expr, want)
		}
		if names["#title"] != "title" || names["#description"] != "description" || names["#completed"] != "completed" {
			t.Fatalf("alias inesperados: %v", names)
		}
		if v, ok := values[":title"].(*types.AttributeValueMemberS); !ok || v.Value != title {
			t.Fatalf("valor :title inesperado: %#v", values[":title"])
		}
		if v, ok := values[":description"].(*types.AttributeValueMemberS); !ok || v.Value != description {
			t.Fatalf("valor :description inesperado: %#v", values[":description"])
		}
		if v, ok := values[":completed"].(*types.AttributeValueMemberBOOL); !ok || v.Value != completed {
			t.Fatalf("valor :completed inesperado: %#v", values[":completed"])
		}
		if len(names) != 3 || len(values) != 3 {
			t.Fatalf("se esperaban 3 alias y 3 valores; names=%d values=%d", len(names), len(values))
		}
	})

	t.Run("solo completed falso", func(t *testing.T) {
		falseValue := false
		expr, names, values, err := buildUpdateExpression(task.TaskPatch{Completed: &falseValue})
		if err != nil {
			t.Fatalf("error inesperado: %v", err)
		}
		if expr != "SET #completed = :completed" {
			t.Fatalf("expresión inesperada: %q", expr)
		}
		if len(names) != 1 || len(values) != 1 {
			t.Fatalf("se esperaba solo un campo; names=%v values=%v", names, values)
		}
		if v, ok := values[":completed"].(*types.AttributeValueMemberBOOL); !ok || v.Value {
			t.Fatalf("valor :completed inesperado: %#v", values[":completed"])
		}
	})

	t.Run("solo description vacía", func(t *testing.T) {
		empty := ""
		expr, names, values, err := buildUpdateExpression(task.TaskPatch{Description: &empty})
		if err != nil {
			t.Fatalf("error inesperado: %v", err)
		}
		if expr != "SET #description = :description" {
			t.Fatalf("expresión inesperada: %q", expr)
		}
		if names["#description"] != "description" || values[":description"] == nil {
			t.Fatalf("names=%v values=%v", names, values)
		}
	})

	t.Run("parche vacío", func(t *testing.T) {
		if _, _, _, err := buildUpdateExpression(task.TaskPatch{}); err == nil {
			t.Fatal("se esperaba error para un parche vacío")
		}
	})
}
