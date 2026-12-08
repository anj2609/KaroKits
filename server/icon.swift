// App icon from the client's Studio choices: their emoji on a gradient of their two colours.
// 1024×1024, no transparency (Apple rejects icons with an alpha channel).
//   swift icon.swift "🍽️" "#8B5CF6" "#FFB703" out.png
import AppKit

let args = CommandLine.arguments
guard args.count == 5 else {
  FileHandle.standardError.write("usage: icon.swift <emoji> <primary hex> <accent hex> <out.png>\n".data(using: .utf8)!)
  exit(2)
}

func color(_ hex: String) -> NSColor {
  var h = hex.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: "#", with: "")
  if h.count == 3 { h = h.map { "\($0)\($0)" }.joined() }
  let v = UInt32(h, radix: 16) ?? 0x6D4AFF
  return NSColor(srgbRed: CGFloat((v >> 16) & 0xFF) / 255, green: CGFloat((v >> 8) & 0xFF) / 255, blue: CGFloat(v & 0xFF) / 255, alpha: 1)
}

let size = 1024
// RGBX: 32 bits per pixel with the alpha byte ignored, so the PNG has no alpha channel
guard let cg = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { exit(1) }

NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(cgContext: cg, flipped: false)
let rect = NSRect(x: 0, y: 0, width: size, height: size)
NSGradient(starting: color(args[2]), ending: color(args[3]))!.draw(in: rect, angle: -45)

let font = NSFont(name: "Apple Color Emoji", size: 560) ?? NSFont.systemFont(ofSize: 560)
let text = NSAttributedString(string: args[1], attributes: [.font: font])
let box = text.size()
text.draw(at: NSPoint(x: (CGFloat(size) - box.width) / 2, y: (CGFloat(size) - box.height) / 2))
NSGraphicsContext.restoreGraphicsState()

guard let image = cg.makeImage() else { exit(1) }
let rep = NSBitmapImageRep(cgImage: image)
guard let png = rep.representation(using: .png, properties: [:]) else { exit(1) }
try png.write(to: URL(fileURLWithPath: args[4]))
