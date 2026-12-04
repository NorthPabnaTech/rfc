import { NextRequest } from 'next/server';

import { trackOrder } from '@/services/orders';
import { enforceRateLimit, requestIp } from '@/services/rate-limit';
import { AppError } from '@lib/errors';
import {
  getStorefrontOrderBusinesses,
  storefrontError,
  storefrontJson,
  storefrontOptionsResponse,
  verifyStorefrontKey,
} from '@lib/storefront-api';
import { trackOrderSchema } from '@lib/validators/order';

export function OPTIONS() {
  return storefrontOptionsResponse();
}

async function handleTrack(input: unknown, businesses: string[]) {
  const { orderNumber, phone } = trackOrderSchema.parse(input);
  await enforceRateLimit('trackOrder', `ip:${await requestIp()}`, `order:${orderNumber}`);
  const order = await trackOrder(orderNumber, phone, businesses);
  if (!order) throw new AppError('No order found with that number and phone.', 404);
  return order;
}

export async function GET(req: NextRequest) {
  const denied = verifyStorefrontKey(req);
  if (denied) return denied;

  try {
    const businesses = await getStorefrontOrderBusinesses(req);
    const order = await handleTrack(
      {
        orderNumber: req.nextUrl.searchParams.get('orderNumber') ?? '',
        phone: req.nextUrl.searchParams.get('phone') ?? '',
      },
      businesses,
    );
    return storefrontJson(order);
  } catch (error) {
    return storefrontError(error);
  }
}

export async function POST(req: NextRequest) {
  const denied = verifyStorefrontKey(req);
  if (denied) return denied;

  try {
    const businesses = await getStorefrontOrderBusinesses(req);
    const body: unknown = await req.json();
    const order = await handleTrack(body, businesses);
    return storefrontJson(order);
  } catch (error) {
    return storefrontError(error);
  }
}
