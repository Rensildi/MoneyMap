import { createClient } from "@supabase/supabase-js";
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
const portable = import.meta.env.MODE === "portable";
export const cloud = !portable && Boolean(url && key);
export const incompleteConfig = !portable && Boolean(url) !== Boolean(key);
// The local entry point never mounts authentication or calls any cloud service.
const client = cloud ? createClient(url, key) : undefined;
export function database() {
  if (!client)
    throw Error("This action requires a configured Supabase project.");
  return client;
}
