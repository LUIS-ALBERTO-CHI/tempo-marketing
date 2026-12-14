import type { APIRoute } from 'astro';
import {
  INVALID,
  NO_AUTHOR,
  checkBalance,
  createEntry,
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
  const entry = parseEntry(await request.json().catch(() => null));
  if (!entry) return json({ error: INVALID }, 400);
  const author = parseAuthor(url);
  if (author === null) return json({ error: NO_AUTHOR }, 400);
  try {
    const problem = await checkBalance(entry);
    if (problem) return json({ error: problem }, 409);
    return json(await createEntry(entry, author), 201);
  } catch (error) {
    return failure(error);
  }
};
