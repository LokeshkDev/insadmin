import 'dotenv/config';
import fs from 'fs';
import app from './app';
import { connectDB } from './db/connection';
import { AdminUser } from './db/models/AdminUser';
import { getAppAdminConfig } from './db/models/AppConfig';
import { GuidanceStep } from './db/models/GuidanceStep';
import { InfoPoint } from './db/models/InfoPoint';
import { Location } from './db/models/Location';
import { Section } from './db/models/Section';
import { getUploadDir } from './middleware/upload';
import { getPackagesDir } from './services/packageService';
import { ILocation } from './types';

const DEFAULT_LOCATIONS: Array<Omit<ILocation, 'updatedAt'>> = [
  {
    _id: 'cockpit',
    title: 'Cockpit & Avionics',
    shortIntro:
      'Pilot station, flight instrumentation, ejection seat assembly, and heads-up display systems.',
    displayOrder: 1,
  },
  {
    _id: 'nose',
    title: 'Nose Cone & Radar',
    shortIntro:
      'Radome nose cone, airborne fire-control radar array, pitot sensors, and forward electronics.',
    displayOrder: 2,
  },
  {
    _id: 'wingPort',
    title: 'Port Wing & Pylons',
    shortIntro:
      'Port airfoil structure, leading-edge slats, flaps, wing-fold hinge, and stores pylons.',
    displayOrder: 3,
  },
  {
    _id: 'wingStbd',
    title: 'Starboard Wing & Flight Surfaces',
    shortIntro:
      'Starboard airfoil structure, ailerons, internal fuel tanks, and wingtip navigation lights.',
    displayOrder: 4,
  },
  {
    _id: 'fuselage',
    title: 'Fuselage & Propulsion',
    shortIntro:
      'Center airframe structure, engine air intakes, turbofan bays, and dorsal avionics spine.',
    displayOrder: 5,
  },
  {
    _id: 'tail',
    title: 'Tail Section & Arrestor Hook',
    shortIntro:
      'Twin vertical stabilizers, horizontal stabilators, afterburner exhaust nozzles, and carrier arrestor hook.',
    displayOrder: 6,
  },
];

function ensureDirectories(): void {
  fs.mkdirSync(getUploadDir(), { recursive: true });
  fs.mkdirSync(getPackagesDir(), { recursive: true });
}

async function seedDefaultAdmin(): Promise<void> {
  const adminCount = await AdminUser.countDocuments();
  if (adminCount > 0) {
    return;
  }

  const email = (process.env.ADMIN_EMAIL || 'admin@museum.local')
    .trim()
    .toLowerCase();
  const password = process.env.ADMIN_PASSWORD || 'ChangeThisPassword123!';
  const passwordHash = await AdminUser.hashPassword(password);

  await AdminUser.create({
    email,
    passwordHash,
  });
  console.log(`Seeded default admin user: ${email}`);
}

async function seedDefaultLocations(): Promise<void> {
  const locationCount = await Location.countDocuments();
  if (locationCount > 0) {
    return;
  }

  const now = new Date();
  await Location.insertMany(
    DEFAULT_LOCATIONS.map((loc) => ({
      ...loc,
      updatedAt: now,
    }))
  );
  console.log(`Seeded ${DEFAULT_LOCATIONS.length} default aircraft locations`);
}

async function seedDefaultContent(): Promise<void> {
  const sectionCount = await Section.countDocuments();
  if (sectionCount > 0) {
    return;
  }

  await Section.insertMany([
    { _id: 'sec_cockpit_1', locationId: 'cockpit', title: 'Flight Controls', displayOrder: 1 },
    { _id: 'sec_nose_1', locationId: 'nose', title: 'Avionics Bay', displayOrder: 1 },
    { _id: 'sec_wingPort_1', locationId: 'wingPort', title: 'Engine Nacelles 1 & 2', displayOrder: 1 },
    { _id: 'sec_wingStbd_1', locationId: 'wingStbd', title: 'Engine Nacelles 3 & 4', displayOrder: 1 },
    { _id: 'sec_fuselage_1', locationId: 'fuselage', title: 'Weapons Bay & Fuel System', displayOrder: 1 },
    { _id: 'sec_tail_1', locationId: 'tail', title: 'Tail Assembly', displayOrder: 1 },
  ]);

  await InfoPoint.insertMany([
    {
      _id: 'ip_cockpit_1',
      sectionId: 'sec_cockpit_1',
      title: 'Dual Primary Flight Controls',
      body: 'Pilot and co-pilot stations feature dual control yokes, rudder pedals, and six multifunction glass displays for long-endurance maritime patrol.',
      ttsText: 'Welcome to the Flight Cockpit. Dual flight controls and six multifunction displays support long-endurance naval patrol sorties.',
      displayOrder: 1,
    },
    {
      _id: 'ip_nose_1',
      sectionId: 'sec_nose_1',
      title: 'Maritime Surface Search Radar',
      body: 'Behind the composite radome sits an active electronically scanned array radar able to track surface vessels and submarine periscopes.',
      ttsText: 'Inside the nose radome sits a high-power maritime surface search radar capable of detecting periscopes across open ocean.',
      displayOrder: 1,
    },
    {
      _id: 'ip_wingPort_1',
      sectionId: 'sec_wingPort_1',
      title: 'Engines 1 & 2 High-Bypass Turbofans',
      body: 'Mounted on swept underwing pylons, engines one and two deliver high fuel efficiency at low maritime patrol altitudes.',
      ttsText: 'The port wing carries engines one and two, high-bypass turbofans engineered for extended low-altitude maritime patrol.',
      displayOrder: 1,
    },
    {
      _id: 'ip_wingStbd_1',
      sectionId: 'sec_wingStbd_1',
      title: 'Engines 3 & 4 Propulsion & Generators',
      body: 'Engines three and four power integrated drive generators supplying redundant electrical energy to tactical mission systems.',
      ttsText: 'On the starboard wing, engines three and four drive redundant electrical generators powering the aircraft radar and acoustic suites.',
      displayOrder: 1,
    },
    {
      _id: 'ip_fuselage_1',
      sectionId: 'sec_fuselage_1',
      title: 'Internal Heated Weapons Bay',
      body: 'A thermally controlled weapons bay protects anti-submarine torpedoes, depth charges, and naval mines prior to deployment.',
      ttsText: 'The centre fuselage houses a heated internal weapons bay engineered for anti-submarine torpedoes and naval stores.',
      displayOrder: 1,
    },
    {
      _id: 'ip_tail_1',
      sectionId: 'sec_tail_1',
      title: 'Vertical Fin, APU & MAD Boom',
      body: 'The rear empennage houses the Auxiliary Power Unit and magnetic anomaly detection sensors for subsurface tracking.',
      ttsText: 'At the tail assembly sit the auxiliary power unit and magnetic anomaly detection sensors.',
      displayOrder: 1,
    },
  ]);

  await GuidanceStep.insertMany([
    {
      _id: 'guid_cockpit_1',
      locationId: 'cockpit',
      stepOrder: 1,
      narrationText: 'Look directly ahead at the dual glass-cockpit instrument panel and overhead console.',
      highlightTarget: 'cockpit',
    },
    {
      _id: 'guid_cockpit_2',
      locationId: 'cockpit',
      stepOrder: 2,
      narrationText: 'Forward of the cockpit bulkhead lies the Nose and Radar radome.',
      highlightTarget: 'nose',
    },
  ]);
  console.log('Seeded default sections, info points, and guidance steps');
}

async function bootstrap(): Promise<void> {
  ensureDirectories();
  await connectDB();
  await seedDefaultAdmin();
  await getAppAdminConfig();
  await seedDefaultLocations();
  await seedDefaultContent();

  const port = Number(process.env.PORT) || 3001;
  app.listen(port, () => {
    console.log(`Server running on port ${port}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
