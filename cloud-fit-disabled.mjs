// The scheduled worker syncs summaries. Detailed FIT decoding stays in the local app.
export class Decoder {
  constructor() {
    throw new Error("FIT decoding is disabled for scheduled sync.");
  }
}

export const Stream = {
  fromByteArray() {
    throw new Error("FIT decoding is disabled for scheduled sync.");
  },
};
