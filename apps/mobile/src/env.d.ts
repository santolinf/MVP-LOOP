/// <reference types="expo/types" />

// Metro turns an imported image into an asset reference that <Image source> accepts.
declare module "*.png" {
  const source: number;
  export default source;
}
