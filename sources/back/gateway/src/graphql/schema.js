'use strict';

const { buildSchema } = require('graphql');

const taskSchema = `
  type Task {
    id: ID!
    title: String!
    description: String!
    completed: Boolean!
    createdAt: String!
  }

  type TaskPage {
    items: [Task!]!
    nextCursor: String
  }

  input CreateTaskInput {
    title: String!
    description: String
  }

  type Query {
    tasks(limit: Int = 20, cursor: String): TaskPage!
  }

  type Mutation {
    createTask(input: CreateTaskInput!): Task!
    updateTask(id: ID!, completed: Boolean!): Task!
    deleteTask(id: ID!): Boolean!
  }
`;

/**
 * Construye el schema GraphQL público de tareas.
 * @returns {import('graphql').GraphQLSchema} Schema validado por GraphQL.
 * @throws {Error} Si la definición SDL no cumple la especificación GraphQL.
 */
function createTaskSchema() {
  return buildSchema(taskSchema);
}

module.exports = { createTaskSchema };
