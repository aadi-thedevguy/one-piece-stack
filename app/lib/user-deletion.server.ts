import { adminPlaceholderAvatar, placeholderAvatar } from "~/constants/keys";
import { cache } from "~/lib/cache.server";
import { prisma } from "~/lib/db.server";
import { cancelSubscription } from "~/lib/payment.server";
import { deleteProfileImage } from "~/lib/upload.server";

/**
 * Permanently deletes a user account and all associated data (notes, sessions,
 * profile image, subscription, and optionally owned organisations).
 */
export async function deleteUserAndAssociatedData({
  userId,
  orgIdsToDelete = [],
}: {
  userId: string;
  orgIdsToDelete?: string[];
}) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      image: { select: { objectKey: true } },
      subscription: { select: { id: true, status: true } },
    },
  });

  if (!user) {
    return null;
  }

  if (
    user.subscription &&
    (user.subscription.status === "active" ||
      user.subscription.status === "trialing")
  ) {
    try {
      await cancelSubscription(user.subscription.id);
    } catch {
      // Do not block account deletion if billing provider request fails.
    }
  }

  await prisma.$transaction(async (tx) => {
    if (orgIdsToDelete.length > 0) {
      await tx.organisation.deleteMany({
        where: { id: { in: orgIdsToDelete } },
      });
    }
    await tx.user.delete({ where: { id: userId } });
  });

  if (
    user.image?.objectKey &&
    user.image.objectKey !== placeholderAvatar &&
    user.image.objectKey !== adminPlaceholderAvatar
  ) {
    try {
      await deleteProfileImage(user.image.objectKey);
    } catch {
      // Ignore storage cleanup errors after user deletion.
    }
  }

  await cache.delete(`user-notes:${userId}`);

  return user;
}
