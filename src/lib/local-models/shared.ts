/** Client-safe constants shared by the local-model UI and server. */

/** `provider` value of local (ComfyUI) models in /api/models. */
export const LOCAL_PROVIDER = 'local-comfyui';

export function isLocalProvider(provider: string | null | undefined): boolean {
    return provider === LOCAL_PROVIDER;
}
