import type { APIRoute } from 'astro';
import {
  INVALID,
  NO_AUTHOR,
  checkBalance,
  deleteEntry,
  failure,
  json,
  parseAuthor,
  parseEntry,
  updateEntry,
} from '../../../lib/entries';

export const prerender = false;

const GONE = 'Este registro ya no existe.';
const parseId = (value: string | undefined) => (value && /^\d{1,9}$/.test(value) ? Number(value) : null);

export const PUT: APIRoute = async ({ params, request, url }) => {
  const id = parseId(params.id);
  if (id === null) return json({ error: GONE }, 404);
  const entry = parseEntry(await request.json().catch(() => null));
  if (!entry) return json({ error: INVALID }, 400);
  const author = parseAuthor(url);
  if (author === null) return json({ error: NO_AUTHOR }, 400);
  try {
    const problem = await checkBalance(entry, id);
    if (problem) return json({ error: problem }, 409);
    const updated = await updateEntry(id, entry, author);
    return updated ? json(updated) : json({ error: GONE }, 404);
  } catch (error) {
    return failure(error);
  }
};

export const DELETE: APIRoute = async ({ params, url }) => {
  const id = parseId(params.id);
  if (id === null) return json({ error: GONE }, 404);
  const author = parseAuthor(url);
  if (author === null) return json({ error: NO_AUTHOR }, 400);
  try {
    await deleteEntry(id, author);
    return json({ ok: true });
  } catch (error) {
    return failure(error);
  }
};
