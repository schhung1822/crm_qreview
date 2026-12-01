// Ô hạt nhiễu lặp lại để tạo hiệu ứng noise trên nền. Chỉ chạy ở trình duyệt.
// Dùng số ngẫu nhiên có hạt giống cố định nên ảnh xem trước và ảnh xuất ra giống nhau.
export function createNoiseTile(size = 540): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d')!;
  const image = context.createImageData(size, size);
  let seed = 0x9e3779b9;
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  for (let index = 0; index < image.data.length; index += 4) {
    const light = random() > 0.5;
    const shade = light ? 255 : 90;
    image.data[index] = shade;
    image.data[index + 1] = light ? 255 : 55;
    image.data[index + 2] = light ? 255 : 70;
    image.data[index + 3] = Math.round(random() * (light ? 200 : 75));
  }
  context.putImageData(image, 0, 0);
  return canvas;
}
