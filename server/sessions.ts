import { run } from './db.ts';
export const revokeUser = (id: number) => run("DELETE FROM sessions WHERE user_id = ? AND kind IN ('user', 'link')", id);
