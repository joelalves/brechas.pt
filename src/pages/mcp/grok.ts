import type { APIRoute } from 'astro'

// Entrada desativada. O serviço de DEV só recebe pistas em /mcp/teste.
export const ALL: APIRoute = () => new Response(null, { status: 404 })
