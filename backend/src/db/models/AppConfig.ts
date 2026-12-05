import mongoose, { Schema } from 'mongoose';

export const DEFAULT_APP_ADMIN_PIN = '202600';
export const GLOBAL_CONFIG_ID = 'global';

export interface IAppConfig {
  _id: string;
  adminPin: string;
  updatedAt?: Date;
}

export function sanitizeAdminPin(raw: unknown): string | null {
  if (typeof raw !== 'string' && typeof raw !== 'number') {
    return null;
  }
  const clean = String(raw).trim();
  if (!/^\d{4,12}$/.test(clean)) {
    return null;
  }
  return clean;
}

const appConfigSchema = new Schema<IAppConfig>(
  {
    _id: {
      type: String,
      default: GLOBAL_CONFIG_ID,
    },
    adminPin: {
      type: String,
      default: DEFAULT_APP_ADMIN_PIN,
      trim: true,
    },
    updatedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    versionKey: false,
  }
);

export const AppConfig = mongoose.model<IAppConfig>('AppConfig', appConfigSchema);

export async function getAppAdminConfig(): Promise<{
  adminPin: string;
  isDefault: boolean;
  updatedAt: string;
}> {
  let doc = await AppConfig.findById(GLOBAL_CONFIG_ID).lean();
  if (!doc) {
    const created = await AppConfig.create({
      _id: GLOBAL_CONFIG_ID,
      adminPin: DEFAULT_APP_ADMIN_PIN,
      updatedAt: new Date(),
    });
    doc = created.toObject();
  }
  const pin = sanitizeAdminPin(doc.adminPin) || DEFAULT_APP_ADMIN_PIN;
  return {
    adminPin: pin,
    isDefault: pin === DEFAULT_APP_ADMIN_PIN,
    updatedAt: doc.updatedAt
      ? new Date(doc.updatedAt).toISOString()
      : new Date().toISOString(),
  };
}

export async function getAppAdminPin(): Promise<string> {
  try {
    const cfg = await getAppAdminConfig();
    return cfg.adminPin;
  } catch {
    return DEFAULT_APP_ADMIN_PIN;
  }
}

export async function setAppAdminPin(rawPin: unknown): Promise<{
  adminPin: string;
  isDefault: boolean;
  updatedAt: string;
}> {
  const clean = sanitizeAdminPin(rawPin);
  if (!clean) {
    throw new Error('Admin PIN must be 4 to 12 digits.');
  }
  const now = new Date();
  const updated = await AppConfig.findOneAndUpdate(
    { _id: GLOBAL_CONFIG_ID },
    { $set: { adminPin: clean, updatedAt: now } },
    { upsert: true, new: true }
  ).lean();
  const pin = sanitizeAdminPin(updated?.adminPin) || clean;
  return {
    adminPin: pin,
    isDefault: pin === DEFAULT_APP_ADMIN_PIN,
    updatedAt: updated?.updatedAt
      ? new Date(updated.updatedAt).toISOString()
      : now.toISOString(),
  };
}

export async function resetAppAdminPin(): Promise<{
  adminPin: string;
  isDefault: boolean;
  updatedAt: string;
}> {
  return setAppAdminPin(DEFAULT_APP_ADMIN_PIN);
}

export default AppConfig;
