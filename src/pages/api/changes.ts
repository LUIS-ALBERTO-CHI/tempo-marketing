import type { APIRoute } from 'astro';
import { failure, json, listChanges } from '../../lib/entries';

export const prerender = false;

export const GET: APIRoute = async () => {
  try {
    return json(await listChanges());
  } catch (error) {
    return failure(error);
  }
};
