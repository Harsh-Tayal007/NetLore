import qrcode from "qrcode-generator";

export function qrGeometry(value: string) {
  const qr = qrcode(0,"M");
  qr.addData(value,"Byte");
  qr.make();
  const margin = 4;
  const modules = qr.getModuleCount();
  const path: string[] = [];
  for (let row=0; row<modules; row++) {
    for (let column=0; column<modules; column++) {
      if (qr.isDark(row,column)) path.push(`M${column+margin} ${row+margin}h1v1h-1z`);
    }
  }
  return { size:modules+margin*2,path:path.join("") };
}

export function qrSvg({ size,path }: ReturnType<typeof qrGeometry>) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size*8}" height="${size*8}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="white"/><path d="${path}" fill="black"/></svg>`;
}
