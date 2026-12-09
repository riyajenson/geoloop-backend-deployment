import supabase, { supabaseServiceRole } from '../config/supabase.js'

export async function getStatsByUserId(userId) {
  const { data, error } = await supabase
    .from('user_stats')
    .select('*')
    .eq('user_id', userId)
    .single()

  if (error) {
    throw error
  }

  return data
}

export async function createStats(userId) {
  const { data, error } = await supabase
    .from('user_stats')
    .insert([{ user_id: userId }])
    .select()
    .single()

  if (error) {
    throw error
  }

  return data
}

export async function updateStatsByUserId(userId, updates) {
  const { data, error } = await supabase
    .from('user_stats')
    .update(updates)
    .eq('user_id', userId)
    .select()
    .single()

  if (error) {
    throw error
  }

  return data
}

export async function incrementStats(userId, { energy }) {
  const { data, error } = await supabaseServiceRole.rpc('increment_user_energy', {
    target_user_id: userId,
    energy_increment: energy,
  })

  if (error) {
    throw error
  }

  return data
}
