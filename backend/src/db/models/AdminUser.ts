import bcrypt from 'bcryptjs';
import mongoose, { Document, Model, Schema } from 'mongoose';
import { IAdminUser } from '../../types';

const SALT_ROUNDS = 12;

export interface IAdminUserMethods {
  comparePassword(plain: string): Promise<boolean>;
}

export interface IAdminUserDocument
  extends IAdminUser,
    IAdminUserMethods,
    Document {
  password?: string;
}

export interface IAdminUserModel extends Model<IAdminUserDocument> {
  findByEmail(email: string): Promise<IAdminUserDocument | null>;
  hashPassword(plain: string): Promise<string>;
}

const adminUserSchema = new Schema<IAdminUserDocument, IAdminUserModel>(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      required: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    versionKey: false,
  }
);

adminUserSchema
  .virtual('password')
  .set(function (
    this: IAdminUserDocument & { _plainPassword?: string },
    plain: string
  ) {
    this._plainPassword = plain;
  });

adminUserSchema.pre('validate', async function () {
  const doc = this as IAdminUserDocument & { _plainPassword?: string };
  if (doc._plainPassword) {
    doc.passwordHash = await bcrypt.hash(doc._plainPassword, SALT_ROUNDS);
    doc._plainPassword = undefined;
  }
});

adminUserSchema.statics.findByEmail = function (
  email: string
): Promise<IAdminUserDocument | null> {
  return this.findOne({ email: email.trim().toLowerCase() });
};

adminUserSchema.statics.hashPassword = function (
  plain: string
): Promise<string> {
  return bcrypt.hash(plain, SALT_ROUNDS);
};

adminUserSchema.methods.comparePassword = function (
  plain: string
): Promise<boolean> {
  return bcrypt.compare(plain, this.passwordHash);
};

export const AdminUser = mongoose.model<IAdminUserDocument, IAdminUserModel>(
  'AdminUser',
  adminUserSchema
);

export default AdminUser;
