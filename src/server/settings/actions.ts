"use server";

import { db } from "@/lib/db";
import { Prisma } from "@prisma/client";
import { revalidatePath, revalidateTag } from "next/cache";
import { makeCrud } from "./_crud";
import { requireModule, requireUser, requireWrite } from "@/lib/authz";

const addSortOrder = (data: Record<string, unknown>) => ({
  ...data,
  sortOrder: data.sortOrder ?? 0,
});

const roleCrud = makeCrud({ model: db.role, path: "/settings/users" });
const categoryCrud = makeCrud({ model: db.category, path: "/settings/categories", prepareCreate: addSortOrder });
const unitCrud = makeCrud({ model: db.unit, path: "/settings/units" });
const areaCrud = makeCrud({ model: db.area, path: "/settings/areas", prepareCreate: addSortOrder });
const shiftCrud = makeCrud({ model: db.shift, path: "/settings/shifts" });
const paymentMethodCrud = makeCrud({ model: db.paymentMethod, path: "/settings/payment-methods", prepareCreate: addSortOrder });
const toppingGroupCrud = makeCrud({ model: db.toppingGroup, path: "/settings/toppings" });
const toppingCrud = makeCrud({ model: db.topping, path: "/settings/toppings", prepareCreate: addSortOrder });

// ============ General Config ============
export async function getGeneralConfig() {
  await requireUser();
  return db.generalConfig.findFirst({ where: { id: "default" } });
}

export async function updateGeneralConfig(data: {
  restaurantName: string;
  address?: string;
  phone?: string;
  email?: string;
  taxCode?: string;
  taxMode?: string;
  logoUrl?: string;
  currencyCode?: string;
}) {
  await requireWrite("settings");
  await db.generalConfig.upsert({
    where: { id: "default" },
    create: { ...data },
    update: data,
  });
  revalidatePath("/settings");
}

// ============ Users ============
export async function getUsers() {
  await requireModule("settings");
  return db.user.findMany({
    include: { role: true },
    omit: { password: true },
    orderBy: { createdAt: "desc" },
  });
}

export async function getRoles() {
  await requireModule("settings");
  return db.role.findMany({ orderBy: { createdAt: "asc" } });
}

export async function createUser(data: {
  username: string;
  password: string;
  name: string;
  roleId: string;
}) {
  await requireWrite("settings");
  const { hash } = await import("bcryptjs");
  const hashed = await hash(data.password, 12);
  await db.user.create({ data: { ...data, password: hashed } });
  revalidatePath("/settings/users");
}

export async function updateUser(id: string, data: {
  name?: string;
  roleId?: string;
  password?: string;
}) {
  await requireWrite("settings");
  const update: Record<string, unknown> = { ...data };
  if (data.password) {
    const { hash } = await import("bcryptjs");
    update.password = await hash(data.password, 12);
  } else delete update.password;
  await db.user.update({ where: { id }, data: update as Prisma.UserUpdateInput });
  revalidatePath("/settings/users");
}

export async function deleteUser(id: string) {
  await requireWrite("settings");
  await db.user.delete({ where: { id } });
  revalidatePath("/settings/users");
}

// ============ Roles ============
export async function createRole(data: { name: string; permissions: string }) {
  await requireWrite("settings");
  return roleCrud.create(data);
}

export async function updateRole(id: string, data: { name?: string; permissions?: string; scopes?: string }) {
  await requireWrite("settings");
  return roleCrud.update(id, data);
}

export async function deleteRole(id: string) {
  await requireWrite("settings");
  return roleCrud.remove(id);
}

// ============ Categories ============
export async function getCategories() {
  await requireUser();
  return db.category.findMany({
    include: { _count: { select: { products: true } } },
    orderBy: { sortOrder: "asc" },
  });
}

export async function createCategory(data: { name: string; slug: string; sortOrder?: number; imageUrl?: string }) {
  await requireWrite("settings");
  return categoryCrud.create(data);
}

export async function updateCategory(id: string, data: { name?: string; slug?: string; sortOrder?: number }) {
  await requireWrite("settings");
  return categoryCrud.update(id, data);
}

export async function deleteCategory(id: string) {
  await requireWrite("settings");
  return categoryCrud.remove(id);
}

// ============ VAT ============
export async function getVats() {
  await requireUser();
  return db.vat.findMany({ orderBy: { createdAt: "asc" } });
}

export async function upsertVat(id: string, data: { code: string; name: string; rate: number }) {
  await requireWrite("settings");
  await db.vat.update({ where: { id }, data });
  revalidatePath("/settings/vat");
}

// ============ Excise Tax ============
export async function getExciseTaxes() {
  await requireUser();
  return db.exciseTax.findMany({ orderBy: { createdAt: "asc" } });
}

export async function upsertExciseTax(id: string, data: { code: string; name: string; rate: number }) {
  await requireWrite("settings");
  await db.exciseTax.update({ where: { id }, data });
  revalidatePath("/settings/excise-tax");
}

// ============ Units ============
export async function getUnits() {
  await requireUser();
  return db.unit.findMany({ orderBy: { createdAt: "asc" } });
}

export async function createUnit(data: { name: string }) {
  await requireWrite("settings");
  return unitCrud.create(data);
}

export async function updateUnit(id: string, data: { name: string }) {
  await requireWrite("settings");
  return unitCrud.update(id, data);
}

export async function deleteUnit(id: string) {
  await requireWrite("settings");
  return unitCrud.remove(id);
}

// ============ Areas ============
export async function getAreas() {
  await requireUser();
  return db.area.findMany({
    include: {
      tables: { orderBy: { name: "asc" } },
      _count: { select: { tables: true } },
    },
    orderBy: { sortOrder: "asc" },
  });
}

export async function createArea(data: { name: string; type: string; sortOrder?: number }) {
  await requireWrite("settings");
  return areaCrud.create(data);
}

export async function updateArea(id: string, data: { name?: string; type?: string; sortOrder?: number }) {
  await requireWrite("settings");
  return areaCrud.update(id, data);
}

export async function deleteArea(id: string) {
  await requireWrite("settings");
  return areaCrud.remove(id);
}

// ============ Tables ============
export async function createTable(data: {
  name: string;
  areaId: string;
  capacity?: number | string;
  positionX?: number | string;
  positionY?: number | string;
  isKaraoke?: boolean;
  karaokePricingId?: string | null;
}) {
  await requireWrite("settings");
  await db.table.create({
    data: {
      name: data.name,
      areaId: data.areaId,
      capacity: Number(data.capacity ?? 4),
      positionX: Number(data.positionX ?? 0),
      positionY: Number(data.positionY ?? 0),
      isKaraoke: data.isKaraoke ?? false,
      karaokePricingId: data.karaokePricingId || null,
    },
  });
  revalidatePath("/settings/areas");
}

export async function updateTable(id: string, data: {
  name?: string;
  capacity?: number | string;
  positionX?: number | string;
  positionY?: number | string;
  isKaraoke?: boolean;
  karaokePricingId?: string | null;
}) {
  await requireWrite("settings");
  const clean: Record<string, unknown> = {};
  if (data.name !== undefined) clean.name = data.name;
  if (data.capacity !== undefined) clean.capacity = Number(data.capacity);
  if (data.positionX !== undefined) clean.positionX = Number(data.positionX);
  if (data.positionY !== undefined) clean.positionY = Number(data.positionY);
  if (data.isKaraoke !== undefined) clean.isKaraoke = data.isKaraoke;
  if (data.karaokePricingId !== undefined) clean.karaokePricingId = data.karaokePricingId || null;
  await db.table.update({ where: { id }, data: clean as Prisma.TableUpdateInput });
  revalidatePath("/settings/areas");
}

export async function deleteTable(id: string) {
  await requireWrite("settings");
  await db.table.delete({ where: { id } });
  revalidatePath("/settings/areas");
}

// ============ Shifts ============
export async function getShifts() {
  await requireUser();
  return db.shift.findMany({
    include: { _count: { select: { assignments: true } } },
    orderBy: { createdAt: "asc" },
  });
}

export async function createShift(data: { name: string; startTime: string; endTime: string }) {
  await requireWrite("settings");
  return shiftCrud.create(data);
}

export async function updateShift(id: string, data: { name?: string; startTime?: string; endTime?: string }) {
  await requireWrite("settings");
  return shiftCrud.update(id, data);
}

export async function deleteShift(id: string) {
  await requireWrite("settings");
  return shiftCrud.remove(id);
}

// ============ Printers ============
export async function getPrinters() {
  await requireUser();
  return db.printer.findMany({
    include: { areas: { include: { area: true } }, printTemplates: true },
    orderBy: { createdAt: "asc" },
  });
}

export async function getPrinters_list() {
  await requireUser();
  return db.printer.findMany({
    select: { id: true, name: true },
    orderBy: { createdAt: "asc" },
  });
}

export async function createPrinter(data: {
  name: string;
  type: string;
  ipAddress: string;
  port?: number;
  paperWidth?: number;
  areaIds?: string[];
}) {
  await requireWrite("settings");
  const { areaIds, ...printerData } = data;
  await db.printer.create({
    data: {
      ...printerData,
      areas: areaIds ? {
        create: areaIds.map(areaId => ({ areaId })),
      } : undefined,
    },
  });
  revalidatePath("/settings/printers");
}

export async function updatePrinter(id: string, data: {
  name?: string;
  type?: string;
  ipAddress?: string;
  port?: number;
  paperWidth?: number;
  isActive?: boolean;
  areaIds?: string[];
}) {
  await requireWrite("settings");
  const { areaIds, ...printerData } = data;
  if (areaIds) {
    await db.printerArea.deleteMany({ where: { printerId: id } });
    await db.printerArea.createMany({ data: areaIds.map(areaId => ({ printerId: id, areaId })) });
  }
  await db.printer.update({ where: { id }, data: printerData });
  revalidatePath("/settings/printers");
}

export async function deletePrinter(id: string) {
  await requireWrite("settings");
  await db.printer.delete({ where: { id } });
  revalidatePath("/settings/printers");
}

// ============ Payment Methods ============
export async function getPaymentMethods() {
  await requireUser();
  return db.paymentMethod.findMany({ orderBy: { sortOrder: "asc" } });
}

export async function createPaymentMethod(data: { name: string; code: string; sortOrder?: number }) {
  await requireWrite("settings");
  return paymentMethodCrud.create(data);
}

export async function updatePaymentMethod(id: string, data: { name?: string; isActive?: boolean }) {
  await requireWrite("settings");
  return paymentMethodCrud.update(id, data);
}

export async function deletePaymentMethod(id: string) {
  await requireWrite("settings");
  return paymentMethodCrud.remove(id);
}

// ============ System Modules ============
export async function getSystemModules() {
  await requireUser();
  return db.systemModule.findMany();
}

export async function isSystemModuleEnabled(name: string) {
  await requireUser();
  const mod = await db.systemModule.findUnique({ where: { name } });
  return mod?.enabled ?? false;
}

export async function toggleModule(id: string, enabled: boolean) {
  await requireWrite("settings");
  await db.systemModule.update({ where: { id }, data: { enabled } });
  revalidatePath("/settings/modules");
  revalidateTag("system-modules", "max");
}

// ============ Karaoke Pricing ============
export async function getKaraokePricings() {
  await requireUser();
  return db.karaokePricing.findMany({
    include: { area: true },
    orderBy: { createdAt: "asc" },
  });
}

export async function getAreas_list() {
  await requireUser();
  return db.area.findMany({ orderBy: { sortOrder: "asc" } });
}

export async function createKaraokePricing(data: {
  name: string;
  areaId: string;
  startTime: string;
  endTime: string;
  pricePerHour: number;
  minHours?: number;
  dayType?: string;
  timeUnit?: string;
}) {
  await requireWrite("settings");
  await db.karaokePricing.create({ data: { ...data, minHours: data.minHours ?? 1, dayType: data.dayType ?? "ALL", timeUnit: data.timeUnit ?? "HOUR" } });
  revalidatePath("/settings/karaoke");
}

export async function updateKaraokePricing(id: string, data: Record<string, unknown>) {
  await requireWrite("settings");
  await db.karaokePricing.update({ where: { id }, data: data as Prisma.KaraokePricingUpdateInput });
  revalidatePath("/settings/karaoke");
}

export async function deleteKaraokePricing(id: string) {
  await requireWrite("settings");
  await db.karaokePricing.delete({ where: { id } });
  revalidatePath("/settings/karaoke");
}

// ============ Products (basic list) ============
export async function getProducts() {
  await requireUser();
  return db.product.findMany({
    include: {
      category: true, vat: true, exciseTax: true, unit: true,
      toppingGroups: { include: { toppingGroup: { include: { toppings: true } } } },
    },
    orderBy: [{ categoryId: "asc" }, { sortOrder: "asc" }],
  });
}

export async function createProduct(data: {
  name: string;
  slug: string;
  price: number;
  costPrice?: number;
  categoryId: string;
  vatId: string;
  exciseTaxId?: string;
  unitId: string;
  isAvailable?: boolean;
  sortOrder?: number;
}) {
  await requireWrite("settings");
  await db.product.create({ data: { ...data, costPrice: data.costPrice ?? 0, sortOrder: data.sortOrder ?? 0 } });
  revalidatePath("/settings/products");
}

export async function updateProduct(id: string, data: Record<string, unknown>) {
  await requireWrite("settings");
  await db.product.update({ where: { id }, data: data as Prisma.ProductUpdateInput });
  revalidatePath("/settings/products");
}

export async function deleteProduct(id: string) {
  await requireWrite("settings");
  await db.product.delete({ where: { id } });
  revalidatePath("/settings/products");
}

// ============ Product-Topping Linking ============

export async function getProductToppingGroups(productId: string) {
  await requireUser();
  return db.productToppingGroup.findMany({
    where: { productId },
    include: { toppingGroup: true },
  });
}

export async function linkProductToppingGroup(productId: string, toppingGroupId: string) {
  await requireWrite("settings");
  await db.productToppingGroup.create({ data: { productId, toppingGroupId } });
  revalidatePath("/settings/products");
}

export async function unlinkProductToppingGroup(productId: string, toppingGroupId: string) {
  await requireWrite("settings");
  await db.productToppingGroup.delete({
    where: { productId_toppingGroupId: { productId, toppingGroupId } },
  });
  revalidatePath("/settings/products");
}

// ============ Ingredients ============
export async function getIngredients() {
  await requireUser();
  return db.ingredient.findMany({ orderBy: { name: "asc" } });
}

export async function createIngredient(data: {
  name: string;
  purchaseUnit: string;
  baseUnit: string;
  conversionFactor?: number;
  purchasePrice?: number;
  costPerBaseUnit?: number;
  minStock?: number;
  supplier?: string;
}) {
  await requireWrite("settings", "inventory");
  const factor = data.conversionFactor ?? 1;
  const price = data.purchasePrice ?? 0;
  await db.ingredient.create({
    data: {
      ...data,
      conversionFactor: factor,
      purchasePrice: price,
      costPerBaseUnit: factor > 0 ? price / factor : 0,
    },
  });
  revalidatePath("/settings/ingredients");
}

export async function updateIngredient(id: string, data: Record<string, unknown>) {
  await requireWrite("settings", "inventory");
  if (data.purchasePrice !== undefined || data.conversionFactor !== undefined) {
    const item = await db.ingredient.findUnique({ where: { id } });
    if (item) {
      const factor = (data.conversionFactor ?? item.conversionFactor) as number;
      const price = (data.purchasePrice ?? item.purchasePrice) as number;
      data.costPerBaseUnit = factor > 0 ? price / factor : 0;
    }
  }
  await db.ingredient.update({ where: { id }, data: data as Prisma.IngredientUpdateInput });
  revalidatePath("/settings/ingredients");
}

export async function deleteIngredient(id: string) {
  await requireWrite("settings", "inventory");
  await db.ingredient.delete({ where: { id } });
  revalidatePath("/settings/ingredients");
}

// ============ Toppings ============
export async function getToppingGroups() {
  await requireUser();
  return db.toppingGroup.findMany({
    include: { toppings: { orderBy: { sortOrder: "asc" } }, _count: { select: { toppings: true } } },
    orderBy: { createdAt: "asc" },
  });
}

export async function createToppingGroup(data: { name: string; type: string }) {
  await requireWrite("settings");
  return toppingGroupCrud.create(data);
}

export async function updateToppingGroup(id: string, data: { name?: string; type?: string }) {
  await requireWrite("settings");
  return toppingGroupCrud.update(id, data);
}

export async function deleteToppingGroup(id: string) {
  await requireWrite("settings");
  return toppingGroupCrud.remove(id);
}

export async function createTopping(data: { name: string; price: number; toppingGroupId: string; sortOrder?: number }) {
  await requireWrite("settings");
  return toppingCrud.create(data);
}

export async function updateTopping(id: string, data: { name?: string; price?: number }) {
  await requireWrite("settings");
  return toppingCrud.update(id, data);
}

export async function deleteTopping(id: string) {
  await requireWrite("settings");
  return toppingCrud.remove(id);
}

// ============ Discounts ============
export async function getDiscounts() {
  await requireUser();
  return db.discount.findMany({ orderBy: { createdAt: "desc" } });
}

export async function createDiscount(data: {
  name: string;
  type: string;
  value: number;
  scope?: string;
  startDate?: string;
  endDate?: string;
  happyHourStart?: string;
  happyHourEnd?: string;
  minOrderValue?: number;
  dayOfWeek?: string;
  categoryIds?: string;
  isActive?: boolean;
}) {
  await requireWrite("settings");
  await db.discount.create({
    data: {
      name: data.name,
      type: data.type,
      value: data.value,
      scope: data.scope ?? "ALL",
      startDate: data.startDate ? new Date(data.startDate) : null,
      endDate: data.endDate ? new Date(data.endDate) : null,
      happyHourStart: data.happyHourStart || null,
      happyHourEnd: data.happyHourEnd || null,
      minOrderValue: data.minOrderValue || null,
      dayOfWeek: data.dayOfWeek || null,
      categoryIds: data.categoryIds || null,
      isActive: data.isActive ?? true,
    },
  });
  revalidatePath("/settings/discounts");
}

export async function updateDiscount(id: string, data: Record<string, unknown>) {
  await requireWrite("settings");
  await db.discount.update({ where: { id }, data: data as Prisma.DiscountUpdateInput });
  revalidatePath("/settings/discounts");
}

export async function deleteDiscount(id: string) {
  await requireWrite("settings");
  await db.discount.delete({ where: { id } });
  revalidatePath("/settings/discounts");
}

// ============ Service Charges ============
export async function getServiceCharges() {
  await requireUser();
  return db.serviceCharge.findMany({
    include: { area: true },
    orderBy: { createdAt: "desc" },
  });
}

export async function createServiceCharge(data: {
  name: string;
  type: string;
  value: number;
  scope?: string;
  applyCondition?: string;
  areaId?: string;
  categoryIds?: string;
  startDate?: string;
  endDate?: string;
  minOrderValue?: number;
  minGuestCount?: number;
  isActive?: boolean;
}) {
  await requireWrite("settings");
  await db.serviceCharge.create({
    data: {
      name: data.name,
      type: data.type,
      value: data.value,
      scope: data.scope ?? "ALL",
      applyCondition: data.applyCondition || "ALL_DAYS",
      areaId: data.areaId || null,
      categoryIds: data.categoryIds || null,
      startDate: data.startDate ? new Date(data.startDate) : null,
      endDate: data.endDate ? new Date(data.endDate) : null,
      minOrderValue: data.minOrderValue || null,
      minGuestCount: data.minGuestCount || null,
      isActive: data.isActive ?? true,
    },
  });
  revalidatePath("/settings/service-charges");
}

export async function updateServiceCharge(id: string, data: Record<string, unknown>) {
  await requireWrite("settings");
  await db.serviceCharge.update({ where: { id }, data: data as Prisma.ServiceChargeUpdateInput });
  revalidatePath("/settings/service-charges");
}

export async function deleteServiceCharge(id: string) {
  await requireWrite("settings");
  await db.serviceCharge.delete({ where: { id } });
  revalidatePath("/settings/service-charges");
}

// ============ Print Templates ============
export async function getPrintTemplates() {
  await requireUser();
  return db.printTemplate.findMany({
    include: { printer: true },
    orderBy: { createdAt: "asc" },
  });
}

export async function createPrintTemplate(data: {
  name: string;
  type: string;
  printerId: string;
  width?: number;
  config?: string;
  isDefault?: boolean;
}) {
  await requireWrite("settings");
  if (data.isDefault) {
    await db.printTemplate.updateMany({ where: { type: data.type }, data: { isDefault: false } });
  }
  await db.printTemplate.create({
    data: { ...data, width: data.width ?? 80, config: data.config ?? "{}", isDefault: data.isDefault ?? false },
  });
  revalidatePath("/settings/print-templates");
}

export async function updatePrintTemplate(id: string, data: Record<string, unknown>) {
  await requireWrite("settings");
  if (data.isDefault) {
    const tpl = await db.printTemplate.findUnique({ where: { id } });
    if (tpl) await db.printTemplate.updateMany({ where: { type: tpl.type }, data: { isDefault: false } });
  }
  await db.printTemplate.update({ where: { id }, data: data as Prisma.PrintTemplateUpdateInput });
  revalidatePath("/settings/print-templates");
}

export async function deletePrintTemplate(id: string) {
  await requireWrite("settings");
  await db.printTemplate.delete({ where: { id } });
  revalidatePath("/settings/print-templates");
}

// ============ Holidays ============
export async function getHolidays() {
  await requireUser();
  return db.holiday.findMany({ orderBy: { date: "asc" } });
}

export async function createHoliday(data: { name: string; date: string; recurring?: boolean }) {
  await requireWrite("settings");
  await db.holiday.create({
    data: { name: data.name, date: new Date(data.date), recurring: data.recurring ?? true },
  });
  revalidatePath("/settings/holidays");
}

export async function updateHoliday(id: string, data: { name: string; date: string; recurring?: boolean }) {
  await requireWrite("settings");
  await db.holiday.update({
    where: { id },
    data: { name: data.name, date: new Date(data.date), recurring: data.recurring ?? true },
  });
  revalidatePath("/settings/holidays");
}

export async function deleteHoliday(id: string) {
  await requireWrite("settings");
  await db.holiday.delete({ where: { id } });
  revalidatePath("/settings/holidays");
}

// ============ Currencies ============
export async function getCurrencies() {
  await requireUser();
  return db.currency.findMany({ orderBy: { sortOrder: "asc" } });
}
export async function getDefaultCurrency() {
  await requireUser();
  return db.currency.findFirst({ where: { isDefault: true } });
}
export async function createCurrency(data: { code: string; name: string; symbol: string; rate: number }) {
  await requireWrite("settings");
  await db.currency.create({ data });
  revalidatePath("/settings/currencies");
}
export async function updateCurrency(id: string, data: { code?: string; name?: string; symbol?: string; rate?: number; isDefault?: boolean }) {
  await requireWrite("settings");
  if (data.isDefault) {
    // Unset previous default
    await db.currency.updateMany({ where: { isDefault: true }, data: { isDefault: false } });
  }
  await db.currency.update({ where: { id }, data });
  revalidatePath("/settings/currencies");
}
export async function deleteCurrency(id: string) {
  await requireWrite("settings");
  await db.currency.delete({ where: { id } });
  revalidatePath("/settings/currencies");
}
