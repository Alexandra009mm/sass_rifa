import { handleAdminRaffleStatusRoute } from "@/modules/raffles/raffle-route-helper";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return handleAdminRaffleStatusRoute(request, context, "PUBLISHED");
}
