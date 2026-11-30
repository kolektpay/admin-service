-- Business preferences, configured by admins on the Settings page:
-- branding (name, tagline, colours), payment receipt, institution contact and
-- academic configuration. One row per business; a business with no row uses
-- the defaults. Uploaded images (logo, receipt crest, signature) are stored
-- as raw bytes in their own table, one of each kind per business.
-- New tables only; no existing data changes.

-- CreateEnum
CREATE TYPE "InstitutionType" AS ENUM ('k12', 'tertiary');

-- CreateEnum
CREATE TYPE "PreferenceImageKind" AS ENUM ('logo', 'receipt_crest', 'signature');

-- CreateTable
CREATE TABLE "business_preferences" (
    "id" BIGSERIAL NOT NULL,
    "business_id" BIGINT NOT NULL,
    "display_name" VARCHAR(100),
    "tagline" VARCHAR(100),
    "primary_color" VARCHAR(7),
    "secondary_color" VARCHAR(7),
    "receipt_subtitle" VARCHAR(150),
    "receipt_watermark_text" VARCHAR(40),
    "receipt_show_watermark" BOOLEAN,
    "receipt_address_line1" VARCHAR(255),
    "receipt_address_line2" VARCHAR(255),
    "receipt_signatory_title" VARCHAR(60),
    "receipt_signatory_name" VARCHAR(100),
    "contact_email" VARCHAR(255),
    "contact_phone" VARCHAR(20),
    "website" VARCHAR(255),
    "address" VARCHAR(500),
    "institution_type" "InstitutionType",
    "academic_session" VARCHAR(9),
    "academic_term" VARCHAR(50),
    "updated_by" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "business_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business_preference_images" (
    "id" BIGSERIAL NOT NULL,
    "business_id" BIGINT NOT NULL,
    "kind" "PreferenceImageKind" NOT NULL,
    "data" BYTEA NOT NULL,
    "mime_type" VARCHAR(20) NOT NULL,
    "size" INTEGER NOT NULL,
    "updated_by" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "business_preference_images_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "business_preferences_business_id_key" ON "business_preferences"("business_id");

-- CreateIndex
CREATE UNIQUE INDEX "business_preference_images_business_id_kind_key" ON "business_preference_images"("business_id", "kind");

-- AddForeignKey
ALTER TABLE "business_preferences" ADD CONSTRAINT "business_preferences_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_preferences" ADD CONSTRAINT "business_preferences_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_preference_images" ADD CONSTRAINT "business_preference_images_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_preference_images" ADD CONSTRAINT "business_preference_images_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Enforced whichever service writes the rows
ALTER TABLE "business_preferences"
  ADD CONSTRAINT "business_preferences_primary_color_hex" CHECK ("primary_color" IS NULL OR "primary_color" ~ '^#[0-9A-Fa-f]{6}$'),
  ADD CONSTRAINT "business_preferences_secondary_color_hex" CHECK ("secondary_color" IS NULL OR "secondary_color" ~ '^#[0-9A-Fa-f]{6}$'),
  ADD CONSTRAINT "business_preferences_academic_session_format" CHECK ("academic_session" IS NULL OR "academic_session" ~ '^[0-9]{4}/[0-9]{4}$');

ALTER TABLE "business_preference_images"
  ADD CONSTRAINT "business_preference_images_valid" CHECK (
    "mime_type" IN ('image/png', 'image/jpeg', 'image/webp')
    AND "size" = octet_length("data")
    AND "size" BETWEEN 1 AND 1048576
  );
