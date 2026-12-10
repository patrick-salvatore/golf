/**
 * SERVER LAYER - Courses API
 *
 * Pure HTTP calls to server endpoints.
 * No business logic, no database operations.
 */

import api from '~/api/client';
import type { ServerCourse, ServerHoleDefinition } from './types';

export async function searchCourses(query: string): Promise<ServerCourse[]> {
  const response = await api.get('/courses', { params: { q: query } });
  return response.data.data;
}

export async function getMyCourses(): Promise<ServerCourse[]> {
  const response = await api.get('/courses', { params: { filter: 'mine' } });
  return response.data.data;
}

export async function getCourse(id: number): Promise<ServerCourse> {
  const response = await api.get(`/courses/${id}`);
  return response.data.data;
}

export async function createCourse(course: unknown): Promise<ServerCourse> {
  const response = await api.post('/courses', { course });
  return response.data.data;
}

export async function updateCourse(id: number, course: unknown): Promise<ServerCourse> {
  const response = await api.put(`/courses/${id}`, { course });
  return response.data.data;
}

/**
 * Replace the full holes file for a course (owner only).
 * One atomic write — all holes in a single request.
 */
export async function updateCourseHoles(
  courseId: number,
  holes: ServerHoleDefinition[],
): Promise<void> {
  await api.put(`/courses/${courseId}/holes`, { holes });
}

/**
 * Fetch hole definitions through the API.
 * Use this for draft courses or as a fallback when the direct file URL fails.
 */
export async function getCourseHoles(courseId: number): Promise<ServerHoleDefinition[]> {
  const response = await api.get(`/courses/${courseId}/holes`);
  return response.data.data;
}

export async function publishCourse(id: number): Promise<ServerCourse> {
  const response = await api.put(`/courses/${id}`, {
    course: { status: 'published' },
  });
  return response.data.data;
}

export async function deleteCourse(id: number): Promise<void> {
  await api.delete(`/courses/${id}`);
}
