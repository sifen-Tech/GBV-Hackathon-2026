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
    name: "Police / Security Emergency",
    number: "REPLACE_WITH_VERIFIED_NUMBER",
    availability: "24/7",
    notes: "For immediate physical danger, assault, or urgent law enforcement protection.",
    sort_order: 1,
  },
  {
    contact_id: "medical-ambulance",
    label_key: "medical",
    name: "Ambulance / Medical Emergency",
    number: "REPLACE_WITH_VERIFIED_NUMBER",
    availability: "24/7",
    notes: "For urgent medical care, injury treatment, PEP access, and ambulance dispatch.",
    sort_order: 2,
  },
  {
    contact_id: "gbv-helpline",
    label_key: "gbvHelpline",
    name: "GBV Support Helpline",
    number: "REPLACE_WITH_VERIFIED_NUMBER",
    availability: "24/7",
    notes: "Confidential gender-based violence crisis response and shelter referral.",
    sort_order: 3,
  },
  {
    contact_id: "psychological-emergency",
    label_key: "psychological",
    name: "Psychological Emergency Support",
    number: "REPLACE_WITH_VERIFIED_NUMBER",
    availability: "24/7",
    notes: "Immediate trauma crisis intervention and emotional stabilization support.",
    sort_order: 4,
  },
  {
    contact_id: "legal-assistance",
    label_key: "legal",
    name: "Legal Assistance & Protection",
    number: "REPLACE_WITH_VERIFIED_NUMBER",
    availability: "24/7",
    notes: "Urgent protective orders, legal advocacy, and survivor rights guidance.",
    sort_order: 5,
  },
  {
    contact_id: "women-children-protection",
    label_key: "protectionUnit",
    name: "Women & Children Protection Unit",
    number: "REPLACE_WITH_VERIFIED_NUMBER",
    availability: "24/7",
    notes: "Specialized protection and emergency welfare referrals.",
    sort_order: 6,
  },
];
