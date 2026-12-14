ALTER TABLE "forms" ADD COLUMN "patronymic_question" text;--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "base_full_name" text;--> statement-breakpoint
-- Req 31.6: every existing Student's current full name is its base full name.
UPDATE "students" SET "base_full_name" = "full_name" WHERE "base_full_name" IS NULL;--> statement-breakpoint
ALTER TABLE "forms" DROP CONSTRAINT "forms_name_mode_columns";--> statement-breakpoint
ALTER TABLE "forms" ADD CONSTRAINT "forms_name_mode_columns" CHECK (
    ("forms"."name_mode" = 'single' and "forms"."surname_question" is null and "forms"."first_name_question" is null
       and "forms"."patronymic_question" is null)
    or ("forms"."name_mode" = 'split' and "forms"."full_name_question" is null
       and ("forms"."patronymic_question" is null
            or ("forms"."surname_question" is not null and "forms"."first_name_question" is not null))));