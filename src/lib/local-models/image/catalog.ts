/** Client-safe list of the local image model specs. */

import { FLUX2_KLEIN_SPEC } from '../flux2-klein/spec';
import { KREA2_SPEC } from '../krea2/spec';
import { SDXL_SPEC } from '../sdxl/spec';
import type { LocalImageModelSpec } from './spec';

export const LOCAL_IMAGE_MODEL_SPECS: LocalImageModelSpec[] = [KREA2_SPEC, FLUX2_KLEIN_SPEC, SDXL_SPEC];

export function getLocalImageSpec(modelId: string | null | undefined): LocalImageModelSpec | undefined {
    return LOCAL_IMAGE_MODEL_SPECS.find(s => s.modelId === modelId);
}

export function isLocalImageModelId(modelId: string | null | undefined): boolean {
    return !!getLocalImageSpec(modelId);
}
