import { createClient } from '@supabase/supabase-js'
import type { Database } from '../types/database.types'

// The publishable key is intended for browser use. Database access is protected by RLS.
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://jxyebapldburtudoojth.supabase.co'
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_L0UIZDb5eimDoMR4afm9ow_-VV5x3Zp'

export const supabase = createClient<Database>(supabaseUrl, supabasePublishableKey)
