import prisma from "../config/database";
import { AppError } from "../middleware/error.middleware";

export type WalletOwner =
  | { type: "payment_item"; id: number }
  | { type: "student"; id: number };

/**
 * Find the wallet of a payment item or a student in the admin's business.
 * Both lookups are scoped to that business, so an admin cannot read another
 * business's wallet by guessing an ID: it is reported as not found.
 */
export const resolveOwnerWalletId = async (
  businessId: number | bigint,
  owner: WalletOwner,
): Promise<string> => {
  const business = BigInt(businessId);
  const ownerId = BigInt(owner.id);

  if (owner.type === "payment_item") {
    const paymentItem = await prisma.paymentItems.findFirst({
      where: { id: ownerId, businessId: business, deletedAt: null },
      select: { wallet_id: true },
    });

    if (!paymentItem) {
      throw new AppError("Payment item not found", 404, "PAYMENT_ITEM_NOT_FOUND");
    }
    if (!paymentItem.wallet_id) {
      throw new AppError("This payment item has no wallet yet", 404, "WALLET_NOT_FOUND");
    }
    return paymentItem.wallet_id;
  }

  const studentWallet = await prisma.studentsHasWallets.findUnique({
    where: { student_id_business_id: { student_id: ownerId, business_id: business } },
    select: { wallet_id: true },
  });

  if (!studentWallet) {
    throw new AppError("This student has no wallet in your business", 404, "WALLET_NOT_FOUND");
  }
  return studentWallet.wallet_id;
};
