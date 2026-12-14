/**
 * Control characters and the invisible direction and zero-width marks that could disguise text
 * ("Sale" written backwards to read as something else). Refused in anything staff publish.
 */
export const HIDDEN_CHARACTERS = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩﻿]/;
