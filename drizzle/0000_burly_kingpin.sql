CREATE TYPE "public"."assignment" AS ENUM('auto', 'manual');--> statement-breakpoint
CREATE TYPE "public"."name_mode" AS ENUM('single', 'split');--> statement-breakpoint
CREATE TYPE "public"."sync_error_kind" AS ENUM('cannot_open_form', 'read_failed', 'post_failed', 'other');--> statement-breakpoint
CREATE TYPE "public"."unmatched_reason" AS ENUM('identity_fields_unset', 'identity_answer_empty');--> statement-breakpoint
CREATE TABLE "forms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"google_form_id" text NOT NULL,
	"editor_url" text NOT NULL,
	"title" text,
	"connected" boolean DEFAULT true NOT NULL,
	"current_questions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"name_mode" "name_mode" DEFAULT 'single' NOT NULL,
	"full_name_question" text,
	"surname_question" text,
	"first_name_question" text,
	"group_question" text,
	"name_field_manual" boolean DEFAULT false NOT NULL,
	"group_field_manual" boolean DEFAULT false NOT NULL,
	"name_detected_partial" boolean DEFAULT false NOT NULL,
	"first_synced_at" timestamp (3) with time zone,
	"last_post_at" timestamp (3) with time zone,
	"connected_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"disconnected_at" timestamp (3) with time zone,
	"is_seed" boolean DEFAULT false NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "forms_name_mode_columns" CHECK (
    ("forms"."name_mode" = 'single' and "forms"."surname_question" is null and "forms"."first_name_question" is null)
    or ("forms"."name_mode" = 'split' and "forms"."full_name_question" is null))
);
--> statement-breakpoint
CREATE TABLE "group_aliases" (
	"normalized_name" text PRIMARY KEY NOT NULL,
	"group_id" uuid NOT NULL,
	"display_name" text,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"normalized_name" text NOT NULL,
	"is_seed" boolean DEFAULT false NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "groups_normalized_not_empty" CHECK ("groups"."normalized_name" <> '')
);
--> statement-breakpoint
CREATE TABLE "login_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ip_hash" text NOT NULL,
	"attempted_at" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp (3) with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "student_aliases" (
	"group_id" uuid NOT NULL,
	"normalized_name" text NOT NULL,
	"student_id" uuid NOT NULL,
	"display_name" text,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "student_aliases_group_id_normalized_name_pk" PRIMARY KEY("group_id","normalized_name")
);
--> statement-breakpoint
CREATE TABLE "students" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"full_name" text NOT NULL,
	"normalized_name" text NOT NULL,
	"group_id" uuid NOT NULL,
	"is_seed" boolean DEFAULT false NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"form_id" uuid NOT NULL,
	"response_id" text NOT NULL,
	"submitted_at" timestamp (3) with time zone NOT NULL,
	"answers" jsonb NOT NULL,
	"student_id" uuid,
	"assignment" "assignment",
	"unmatched_reason" "unmatched_reason",
	"received_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"is_seed" boolean DEFAULT false NOT NULL,
	CONSTRAINT "submissions_assignment_consistent" CHECK (
    ("submissions"."student_id" is null and "submissions"."assignment" is null and "submissions"."unmatched_reason" is not null)
    or ("submissions"."student_id" is not null and "submissions"."assignment" is not null and "submissions"."unmatched_reason" is null))
);
--> statement-breakpoint
CREATE TABLE "sync_errors" (
	"form_id" uuid PRIMARY KEY NOT NULL,
	"kind" "sync_error_kind" NOT NULL,
	"message" text NOT NULL,
	"occurred_at" timestamp (3) with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sync_state" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"last_success_at" timestamp (3) with time zone,
	"last_script_version" integer,
	CONSTRAINT "sync_state_singleton" CHECK ("sync_state"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "teacher_notes" (
	"student_id" uuid PRIMARY KEY NOT NULL,
	"body" text NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "teacher_notes_not_blank" CHECK (length(btrim("teacher_notes"."body")) > 0)
);
--> statement-breakpoint
ALTER TABLE "group_aliases" ADD CONSTRAINT "group_aliases_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_aliases" ADD CONSTRAINT "student_aliases_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_aliases" ADD CONSTRAINT "student_aliases_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_form_id_forms_id_fk" FOREIGN KEY ("form_id") REFERENCES "public"."forms"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_errors" ADD CONSTRAINT "sync_errors_form_id_forms_id_fk" FOREIGN KEY ("form_id") REFERENCES "public"."forms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teacher_notes" ADD CONSTRAINT "teacher_notes_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "forms_google_form_id_uq" ON "forms" USING btree ("google_form_id");--> statement-breakpoint
CREATE INDEX "group_aliases_group_idx" ON "group_aliases" USING btree ("group_id");--> statement-breakpoint
CREATE UNIQUE INDEX "groups_normalized_name_uq" ON "groups" USING btree ("normalized_name");--> statement-breakpoint
CREATE INDEX "login_attempts_ip_time_idx" ON "login_attempts" USING btree ("ip_hash","attempted_at");--> statement-breakpoint
CREATE INDEX "sessions_expires_idx" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "student_aliases_student_idx" ON "student_aliases" USING btree ("student_id");--> statement-breakpoint
CREATE UNIQUE INDEX "students_identity_uq" ON "students" USING btree ("group_id","normalized_name");--> statement-breakpoint
CREATE INDEX "students_group_idx" ON "students" USING btree ("group_id");--> statement-breakpoint
CREATE UNIQUE INDEX "submissions_response_id_uq" ON "submissions" USING btree ("response_id");--> statement-breakpoint
CREATE INDEX "submissions_form_submitted_idx" ON "submissions" USING btree ("form_id","submitted_at");--> statement-breakpoint
CREATE INDEX "submissions_student_form_submitted_idx" ON "submissions" USING btree ("student_id","form_id","submitted_at");--> statement-breakpoint
CREATE INDEX "submissions_unmatched_idx" ON "submissions" USING btree ("submitted_at") WHERE "submissions"."student_id" is null;