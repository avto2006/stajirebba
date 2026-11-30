import { createClient } from '@supabase/supabase-js';


const supabaseUrl =
  import.meta.env.VITE_SUPABASE_URL || 'https://pysageylzjwpzeccsstj.supabase.co';
const supabaseAnonKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable__5qMRC3jzcEUmDlQqiS0kQ_IKPnrTjs';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = createClient(supabaseUrl, supabaseAnonKey);