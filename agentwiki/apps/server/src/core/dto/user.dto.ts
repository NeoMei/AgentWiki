import {
  IsEmail,
  IsString,
  IsOptional,
  MaxLength,
  MinLength,
  ValidateIf,
  registerDecorator,
  type ValidationOptions,
} from 'class-validator';

export const AVATAR_PRESET_IDS = [
  'blue',
  'indigo',
  'violet',
  'emerald',
  'teal',
  'amber',
  'rose',
  'slate',
] as const;

export const MAX_AVATAR_DATA_URL_LENGTH = 200_000;
const AVATAR_PRESET_PATTERN = new RegExp(`^preset:(?:${AVATAR_PRESET_IDS.join('|')})$`);
const AVATAR_DATA_URL_PATTERN = /^data:image\/(webp|jpeg|png);base64,([A-Za-z0-9+/]+=*)$/;

function hasExpectedMagicBytes(mimeSubtype: string, base64Payload: string): boolean {
  // Decode only the header bytes needed to verify image magic signatures.
  const head = Buffer.from(base64Payload.slice(0, 32), 'base64');
  if (mimeSubtype === 'png') {
    return head.length >= 8
      && head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47
      && head[4] === 0x0d && head[5] === 0x0a && head[6] === 0x1a && head[7] === 0x0a;
  }
  if (mimeSubtype === 'jpeg') {
    return head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  }
  if (mimeSubtype === 'webp') {
    return head.length >= 12
      && head.subarray(0, 4).toString('ascii') === 'RIFF'
      && head.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  return false;
}

export function isValidAvatarUrl(value: unknown): boolean {
  if (value === null || value === '') return true;
  if (typeof value !== 'string') return false;
  if (AVATAR_PRESET_PATTERN.test(value)) return true;
  if (value.length > MAX_AVATAR_DATA_URL_LENGTH) return false;
  const match = AVATAR_DATA_URL_PATTERN.exec(value);
  if (!match) return false;
  const [, subtype, payload] = match;
  if (payload.length === 0 || payload.length % 4 !== 0) return false;
  return hasExpectedMagicBytes(subtype, payload);
}

function IsValidAvatarUrl(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isValidAvatarUrl',
      target: object.constructor,
      propertyName,
      options: {
        message: 'avatarUrl must be a valid preset or a PNG/JPEG/WebP image data URL within 200KB',
        ...validationOptions,
      },
      validator: {
        validate(value: unknown) {
          return isValidAvatarUrl(value);
        },
      },
    });
  };
}

export class CreateUserDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name: string;

  @IsOptional()
  @IsString()
  @MinLength(6)
  @MaxLength(72)
  password?: string;

}

export class UpdateUserDto {
  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null && value !== '')
  @IsValidAvatarUrl()
  avatarUrl?: string | null;

}
