import api from './client';
import type { ServerCourse, ServerHoleDefinition } from '~/lib/server';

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
 * Replace the full holes file for a course.
 * One atomic write — all 18 holes in a single request.
 * Requires auth; only the course owner may call this.
 */
export async function updateCourseHoles(
  courseId: number,
  holes: ServerHoleDefinition[],
): Promise<void> {
  await api.put(`/courses/${courseId}/holes`, { holes });
}

/**
 * Fetch hole definitions for a course through the API.
 * Used for draft courses (where `hole_definitions_url` is null).
 * For published courses the caller can fetch `hole_definitions_url` directly,
 * but this endpoint works for both.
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

export async function deleteCourse(id: number): Promise<unknown> {
  const response = await api.delete(`/courses/${id}`);
  return response.data;
}
