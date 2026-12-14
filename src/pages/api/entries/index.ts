import type { APIRoute } from 'astro';
import { INVALID, checkBalance, createEntry, failure, json, listEntries, parseEntry } from '../../../lib/entries';

export const prerender = false;

export const GET: APIRoute = async () => {
  try {
    return json(await listEntries());
  } catch (error) {
    return failure(error);
  }
};

export const POST: APIRoute = async ({ request }) => {
  const entry = parseEntry(await request.json().catch(() => null));
  if (!entry) return json({ error: INVALID }, 400);
  try {
    const problem = await checkBalance(entry);
    if (problem) return json({ error: problem }, 409);
    return json(await createEntry(entry), 201);
  } catch (error) {
    return failure(error);
  }
};
