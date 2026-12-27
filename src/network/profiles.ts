export type Skill = 'dispatch' | 'standard' | 'expedited' | 'draft'
export type Action = 'discover' | 'check-rate' | 'write-draft'

export interface Profile {
  readonly id: string
  readonly displayName: string
  readonly owner: string
  readonly skills: readonly Skill[]
  readonly allowedActions: readonly Action[]
  readonly status: 'active' | 'disabled'
}

export type ProfileDirectory = ReadonlyMap<string, Profile>

export function createProfileDirectory(profiles: readonly Profile[]): ProfileDirectory {
  const directory = new Map<string, Profile>()
  for (const profile of profiles) {
    if (directory.has(profile.id)) {
      throw new Error(`Duplicate profile ID: ${profile.id}`)
    }
    directory.set(profile.id, profile)
  }
  return directory
}

export function getProfile(directory: ProfileDirectory, id: string): Profile {
  const profile = directory.get(id)
  if (profile === undefined) {
    throw new Error(`Unknown profile ID: ${id}`)
  }
  return profile
}

export const demoProfiles = createProfileDirectory([
  {
    id: 'piper',
    displayName: 'Piper',
    owner: 'Juniper Dispatch',
    skills: ['dispatch'],
    allowedActions: ['discover'],
    status: 'active',
  },
  {
    id: 'gauge',
    displayName: 'Gauge',
    owner: 'Meridian Rate Lab',
    skills: ['expedited'],
    allowedActions: ['check-rate'],
    status: 'active',
  },
  {
    id: 'atlas',
    displayName: 'Atlas',
    owner: 'Oak Line Freight',
    skills: ['standard'],
    allowedActions: ['check-rate'],
    status: 'active',
  },
  {
    id: 'spare',
    displayName: 'Spare',
    owner: 'Tern Freight Works',
    skills: ['standard', 'expedited'],
    allowedActions: ['check-rate'],
    status: 'active',
  },
  {
    id: 'folio',
    displayName: 'Folio',
    owner: 'Alder Draft Studio',
    skills: ['draft'],
    allowedActions: ['write-draft'],
    status: 'active',
  },
])
