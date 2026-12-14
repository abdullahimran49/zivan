/**
 * What each staff role may do. Pure, so the same rules gate pages, server actions and tests.
 * Plan v2: Owner, Manager, Uploader, Packer. Uploaders add pieces and edit drafts, but cannot put a
 * piece live, change a live piece, or see costs. Packers pack and book orders, and see the delivery
 * address but not the customer's phone number (client question O6).
 */
export const roles = ["OWNER", "MANAGER", "UPLOADER", "PACKER"] as const;
export type Role = (typeof roles)[number];

export const isRole = (value: unknown): value is Role => typeof value === "string" && (roles as readonly string[]).includes(value);

export const permissions = {
  /** See the product list and open a piece. */
  "catalog.view": ["OWNER", "MANAGER", "UPLOADER"],
  /** Create pieces and edit drafts: text, photos, variants, prices, stock. */
  "catalog.edit": ["OWNER", "MANAGER", "UPLOADER"],
  /** Put a piece live, hide it, or archive it; edit a live piece. */
  "catalog.publish": ["OWNER", "MANAGER"],
  /** See and edit the private cost price used for margins. */
  "catalog.cost": ["OWNER", "MANAGER"],
  /** Create, arrange and delete collections, and choose what the shop's menus feature. */
  "catalog.collections": ["OWNER", "MANAGER"],
  /** Create, change and archive discount codes and automatic sales. */
  "discounts.manage": ["OWNER", "MANAGER"],
  /** Publish or hide customer reviews, remove a review's photo, and reply on the shop's behalf. */
  "reviews.manage": ["OWNER", "MANAGER"],
  /** Change the home page and the announcement bar: save a draft, preview it, publish it. */
  "content.edit": ["OWNER", "MANAGER"],
  /** Set the daily silver rate. */
  "silver.set": ["OWNER", "MANAGER"],
  /** See orders and print packing slips. */
  "orders.view": ["OWNER", "MANAGER", "PACKER"],
  /** Mark orders packed and booked with the courier. */
  "orders.pack": ["OWNER", "MANAGER", "PACKER"],
  /** Confirm, cancel, mark delivered or returned, record cash; log calls; switch cash on delivery back on. */
  "orders.manage": ["OWNER", "MANAGER"],
  /** See sales, product and inventory reports, and export them. */
  "sales.view": ["OWNER", "MANAGER"],
  /** See customers' phone numbers. */
  "orders.contact": ["OWNER", "MANAGER"],
  /** See the customer list and customer pages (phone numbers, addresses, order history), and add staff tags. */
  "customers.view": ["OWNER", "MANAGER"],
  /** Download the customer list, and answer a customer's request for a copy of their data or to delete it. */
  "customers.privacy": ["OWNER"],
  /** See the shop's settings: shop info, delivery zones and fees, WhatsApp messages. */
  "settings.view": ["OWNER", "MANAGER"],
  /** Change shop info and delivery zones, fees and holds (they change what customers pay). */
  "settings.edit": ["OWNER"],
  /** Change the WhatsApp messages staff send from the order page. */
  "settings.messages": ["OWNER", "MANAGER"],
  /** Add staff, change roles, deactivate accounts. */
  "staff.manage": ["OWNER"],
  /** Read the audit log. */
  "audit.view": ["OWNER"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof permissions;

export function can(role: Role, permission: Permission): boolean {
  return (permissions[permission] as readonly Role[]).includes(role);
}

export const roleLabels: Record<Role, string> = {
  OWNER: "Owner",
  MANAGER: "Manager",
  UPLOADER: "Uploader",
  PACKER: "Packer",
};

/** Where a role lands after signing in. */
export function homeFor(role: Role) {
  if (can(role, "orders.manage")) return "/admin";
  if (can(role, "catalog.view")) return "/admin/products";
  return can(role, "orders.view") ? "/admin/orders" : "/admin";
}
