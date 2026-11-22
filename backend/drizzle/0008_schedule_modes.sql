CREATE TABLE "modes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE "modes" ADD CONSTRAINT "modes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade ON UPDATE no action;
CREATE INDEX "modes_user_idx" ON "modes" USING btree ("user_id");
CREATE UNIQUE INDEX "modes_user_name_idx" ON "modes" USING btree ("user_id","name");
INSERT INTO "modes" ("user_id", "name") SELECT "id", 'Основной' FROM "users";
ALTER TABLE "lessons" ADD COLUMN "mode_id" uuid;
UPDATE "lessons" SET "mode_id" = (
	SELECT m."id" FROM "modes" m
	WHERE m."user_id" = "lessons"."user_id"
	ORDER BY m."created_at", m."id"
	LIMIT 1
);
ALTER TABLE "lessons" ALTER COLUMN "mode_id" SET NOT NULL;
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_mode_id_modes_id_fk" FOREIGN KEY ("mode_id") REFERENCES "modes"("id") ON DELETE cascade ON UPDATE no action;
CREATE INDEX "lessons_mode_idx" ON "lessons" USING btree ("mode_id");
ALTER TABLE "settings" ADD COLUMN "active_mode_id" uuid;
ALTER TABLE "settings" ADD CONSTRAINT "settings_active_mode_id_modes_id_fk" FOREIGN KEY ("active_mode_id") REFERENCES "modes"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "ranepa_imports" ADD COLUMN "mode_id" uuid;
UPDATE "ranepa_imports" SET "mode_id" = (
	SELECT m."id" FROM "modes" m
	WHERE m."user_id" = "ranepa_imports"."user_id"
	ORDER BY m."created_at", m."id"
	LIMIT 1
);
ALTER TABLE "ranepa_imports" ALTER COLUMN "mode_id" SET NOT NULL;
ALTER TABLE "ranepa_imports" DROP CONSTRAINT "ranepa_imports_user_id_url_pk";
ALTER TABLE "ranepa_imports" ADD CONSTRAINT "ranepa_imports_user_id_mode_id_url_pk" PRIMARY KEY ("user_id","mode_id","url");
ALTER TABLE "ranepa_imports" ADD CONSTRAINT "ranepa_imports_mode_id_modes_id_fk" FOREIGN KEY ("mode_id") REFERENCES "modes"("id") ON DELETE cascade ON UPDATE no action;
