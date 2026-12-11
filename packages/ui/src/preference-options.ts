// The choices on the Preferences screens, shared by the website and the app so their wording cannot drift.

export const IR35_OPTIONS = [["INSIDE", "Inside"], ["OUTSIDE", "Outside"], ["EITHER", "Both"]] as const;

export const LOCATION_OPTIONS = [
  ["ANYWHERE", "Anywhere in the UK"],
  ["LONDON", "London"],
  ["SOUTH_EAST", "South East England"],
  ["SOUTH_WEST", "South West England"],
  ["MIDLANDS", "Midlands"],
  ["NORTH_WEST", "North West England"],
  ["NORTH_EAST", "North East England"],
  ["YORKSHIRE", "Yorkshire & Humber"],
  ["SCOTLAND", "Scotland"],
  ["WALES", "Wales"],
  ["NORTHERN_IRELAND", "Northern Ireland"],
] as const;

export const LONDON_AREA_OPTIONS = [
  ["ANYWHERE_LONDON", "Anywhere in London"],
  ["CENTRAL", "Central London"],
  ["NORTH", "North London"],
  ["SOUTH", "South London"],
  ["EAST", "East London"],
  ["WEST", "West London"],
] as const;

export const TRAVEL_OPTIONS = [["YES", "Yes"], ["NO", "No"], ["DEPENDS", "Depends on location and frequency"]] as const;

export const WORK_PATTERN_OPTIONS = [["REMOTE", "Remote"], ["HYBRID", "Hybrid"], ["ONSITE", "On-site"]] as const;
