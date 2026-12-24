// Vitest starts this once for all tests of apps/api. Each test file then uses a database of its own.
import { startMemoryDatabase } from './memory-database.mjs';

export default async function setup(project) {
  const memory = await startMemoryDatabase();
  project.provide('mongoUri', memory.getUri());
  return () => memory.stop();
}
