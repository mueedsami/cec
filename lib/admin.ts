import { createClient } from '@supabase/supabase-js';
const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const adminClient=url&&key?createClient(url,key,{auth:{storageKey:'ubl-catalogue-admin',persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}}):null;
