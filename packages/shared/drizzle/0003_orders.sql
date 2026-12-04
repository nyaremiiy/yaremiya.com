CREATE TYPE "public"."order_contact_via" AS ENUM('call', 'viber', 'telegram', 'whatsapp');--> statement-breakpoint
CREATE TYPE "public"."order_delivery_method" AS ENUM('pickup', 'local', 'nova_poshta', 'ukrposhta');--> statement-breakpoint
CREATE TYPE "public"."order_event_type" AS ENUM('created', 'status', 'items_changed', 'paid', 'note', 'ttn', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."order_source" AS ENUM('site', 'phone', 'manual');--> statement-breakpoint
CREATE TYPE "public"."order_status" AS ENUM('new', 'confirmed', 'packed', 'shipped', 'done', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."order_payment_method" AS ENUM('cod', 'iban');--> statement-breakpoint
CREATE SEQUENCE "public"."order_number_seq" INCREMENT BY 1 MINVALUE 1001 MAXVALUE 9223372036854775807 START WITH 1001 CACHE 1;--> statement-breakpoint
CREATE TABLE "order_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"order_id" integer NOT NULL,
	"user_id" integer,
	"type" "order_event_type" NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "order_items" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "order_items_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"order_id" integer NOT NULL,
	"plant_id" integer,
	"size_id" integer,
	"name" text NOT NULL,
	"size_label" text DEFAULT '' NOT NULL,
	"photo_key" text,
	"unit_price" integer,
	"qty" integer NOT NULL,
	"is_preorder" boolean DEFAULT false NOT NULL,
	"stock_taken" integer DEFAULT 0 NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "order_items_qty_positive" CHECK ("order_items"."qty" > 0),
	CONSTRAINT "order_items_price_nonnegative" CHECK ("order_items"."unit_price" IS NULL OR "order_items"."unit_price" >= 0),
	CONSTRAINT "order_items_stock_taken_nonnegative" CHECK ("order_items"."stock_taken" >= 0)
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "orders_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"number" integer DEFAULT nextval('order_number_seq') NOT NULL,
	"status" "order_status" DEFAULT 'new' NOT NULL,
	"source" "order_source" DEFAULT 'site' NOT NULL,
	"customer_name" text NOT NULL,
	"customer_last_name" text,
	"phone" text NOT NULL,
	"phone_normalized" text NOT NULL,
	"email" text,
	"contact_via" "order_contact_via" DEFAULT 'call' NOT NULL,
	"delivery_method" "order_delivery_method" NOT NULL,
	"delivery_city" text,
	"delivery_city_ref" text,
	"delivery_branch" text,
	"delivery_branch_ref" text,
	"delivery_address" text,
	"ttn" text,
	"delivery_price" integer,
	"payment_method" "order_payment_method" DEFAULT 'cod' NOT NULL,
	"is_paid" boolean DEFAULT false NOT NULL,
	"paid_at" timestamp with time zone,
	"items_total" integer DEFAULT 0 NOT NULL,
	"total" integer DEFAULT 0 NOT NULL,
	"customer_comment" text,
	"cancel_reason" text,
	"viewed_at" timestamp with time zone,
	"ip_hash" text,
	"idempotency_key" text,
	"created_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"confirmed_at" timestamp with time zone,
	"packed_at" timestamp with time zone,
	"shipped_at" timestamp with time zone,
	"done_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_number_unique" UNIQUE("number"),
	CONSTRAINT "orders_idempotency_key_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "orders_totals_nonnegative" CHECK ("orders"."items_total" >= 0 AND "orders"."total" >= 0),
	CONSTRAINT "orders_delivery_price_nonnegative" CHECK ("orders"."delivery_price" IS NULL OR "orders"."delivery_price" >= 0)
);
--> statement-breakpoint
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_plant_id_plants_id_fk" FOREIGN KEY ("plant_id") REFERENCES "public"."plants"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_size_id_plant_sizes_id_fk" FOREIGN KEY ("size_id") REFERENCES "public"."plant_sizes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_events_order_idx" ON "order_events" USING btree ("order_id","created_at");--> statement-breakpoint
CREATE INDEX "order_items_order_idx" ON "order_items" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "orders_status_created_idx" ON "orders" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "orders_phone_normalized_idx" ON "orders" USING btree ("phone_normalized");--> statement-breakpoint
CREATE INDEX "orders_ip_hash_created_idx" ON "orders" USING btree ("ip_hash","created_at");