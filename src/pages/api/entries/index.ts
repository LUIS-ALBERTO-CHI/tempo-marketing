import type { APIRoute } from 'astro';
import { MAX_BATCH, type EntryInput } from '../../../lib/team';
import {
  INVALID,
  NO_AUTHOR,
  checkUse,
  createEntries,
  failure,
  json,
  listEntries,
  parseAuthor,
  parseEntry,
} from '../../../lib/entries';

export const prerender = false;

export const GET: APIRoute = async () => {
  try {
    return json(await listEntries());
  } catch (error) {
    return failure(error);
  }
};

export const POST: APIRoute = async ({ request, url }) => {
  // El cuerpo es un registro o una lista de ellos (varios días completos de una vez).
  const body = await request.json().catch(() => null);
  const received: unknown[] = Array.isArray(body) ? body : [body];
  const list = received.map(parseEntry).filter((entry): entry is EntryInput => entry !== null);
  if (!list.length || list.length !== received.length || list.length > MAX_BATCH) {
    return json({ error: INVALID }, 400);
  }
  const author = parseAuthor(url);
  if (author === null) return json({ error: NO_AUTHOR }, 400);
  try {
    const problem = await checkUse(list);
    if (problem) return json({ error: problem }, 409);
    const created = await createEntries(list, author);
    return json(Array.isArray(body) ? created : created[0], 201);
  } catch (error) {
    return failure(error);
  }
};
