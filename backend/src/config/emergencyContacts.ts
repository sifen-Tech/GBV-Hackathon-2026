export interface EmergencyContactItem {
  contact_id: string;
  label_key: string;
  name: string;
  number: string;
  availability: string;
  notes?: string;
  sort_order: number;
}

/**
 * Default emergency contacts configuration.
 * Replace placeholder numbers ("REPLACE_WITH_VERIFIED_NUMBER") with verified
 * local emergency and support numbers before production deployment, or edit
 * via the admin emergency contacts collection.
 */
export const DEFAULT_EMERGENCY_CONTACTS: EmergencyContactItem[] = [
  {
    contact_id: "police-emergency",
    label_key: "police",
    name: "Local Police Emergency",
    number: "REPLACE_WITH_VERIFIED_NUMBER",
    availability: "24/7",
    notes: "For immediate physical danger or life-threatening emergencies.",
    sort_order: 1,
  },
  {
    contact_id: "medical-ambulance",
    label_key: "medical",
    name: "Emergency Medical / Ambulance",
    number: "REPLACE_WITH_VERIFIED_NUMBER",
    availability: "24/7",
    notes: "For urgent medical care and ambulance dispatch.",
    sort_order: 2,
  },
  {
    contact_id: "gbv-helpline",
    label_key: "gbvHelpline",
    name: "National GBV Support Helpline",
    number: "REPLACE_WITH_VERIFIED_NUMBER",
    availability: "24/7",
    notes: "Confidential crisis support and shelter referral.",
    sort_order: 3,
  },
  {
    contact_id: "women-children-protection",
    label_key: "protectionUnit",
    name: "Women & Children Protection Unit",
    number: "REPLACE_WITH_VERIFIED_NUMBER",
    availability: "24/7",
    notes: "Specialized protection and emergency assistance.",
    sort_order: 4,
  },
];
