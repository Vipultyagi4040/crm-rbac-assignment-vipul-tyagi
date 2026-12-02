// Mirrors server/src/db/seed.ts so the login screen can offer one-click demo logins.
export const DEMO_PASSWORD = 'Password@123';

export const DEMO_ORGS = [
  {
    name: 'Acme Realty',
    slug: 'acme',
    accounts: [
      { name: 'Kavya Mehta', email: 'kavya@acme.test', role: 'Owner' },
      { name: 'Arjun Rao', email: 'arjun@acme.test', role: 'Manager · all leads' },
      { name: 'Vikram Shah', email: 'vikram@acme.test', role: 'Team Lead · North team' },
      { name: 'Priya Nair', email: 'priya@acme.test', role: 'Senior Caller' },
      { name: 'Rohan Verma', email: 'rohan@acme.test', role: 'Junior Caller' },
      { name: 'Sneha Kulkarni', email: 'sneha@acme.test', role: 'Junior Caller' },
      { name: 'Ananya Das', email: 'ananya@acme.test', role: 'Auditor · masked contacts' },
      { name: 'Neha Joshi', email: 'neha@acme.test', role: 'No template yet' },
    ],
  },
  {
    name: 'Globex Solar',
    slug: 'globex',
    accounts: [
      { name: 'Meera Iyer', email: 'meera@globex.test', role: 'Owner' },
      { name: 'Isha Reddy', email: 'isha@globex.test', role: 'Sales Head' },
      { name: 'Kabir Singh', email: 'kabir@globex.test', role: 'Sales Executive' },
    ],
  },
];
