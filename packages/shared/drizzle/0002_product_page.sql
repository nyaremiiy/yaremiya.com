CREATE TABLE "plant_related" (
	"plant_id" integer NOT NULL,
	"related_id" integer NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "plant_related_plant_id_related_id_pk" PRIMARY KEY("plant_id","related_id"),
	CONSTRAINT "plant_related_not_self" CHECK ("plant_related"."plant_id" <> "plant_related"."related_id")
);
--> statement-breakpoint
ALTER TABLE "plants" ADD COLUMN "specs" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "plant_related" ADD CONSTRAINT "plant_related_plant_id_plants_id_fk" FOREIGN KEY ("plant_id") REFERENCES "public"."plants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plant_related" ADD CONSTRAINT "plant_related_related_id_plants_id_fk" FOREIGN KEY ("related_id") REFERENCES "public"."plants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "plant_related_related_idx" ON "plant_related" USING btree ("related_id");