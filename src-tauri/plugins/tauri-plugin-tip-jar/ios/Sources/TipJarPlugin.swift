// Tip jar: consumable in-app purchases through StoreKit 2.
//
// products({ ids }) -> { products: [{ id, displayName, description, displayPrice, price }] }
// purchase({ id })  -> { status: "purchased" | "cancelled" | "pending" }
//
// Every verified transaction is finished right away (tips unlock nothing), including
// ones that arrive later, such as an Ask to Buy approval.
import StoreKit
import SwiftRs
import Tauri
import UIKit
import WebKit

class ProductsArgs: Decodable {
  let ids: [String]
}

class PurchaseArgs: Decodable {
  let id: String
}

struct TipProduct: Encodable {
  let id: String
  let displayName: String
  let description: String
  let displayPrice: String
  let price: Double
}

struct ProductsResponse: Encodable {
  let products: [TipProduct]
}

struct PurchaseResponse: Encodable {
  let status: String
}

class TipJarPlugin: Plugin {
  private var updates: Task<Void, Never>?

  override func load(webview: WKWebView) {
    updates = Task.detached {
      for await result in Transaction.updates {
        if case .verified(let transaction) = result {
          await transaction.finish()
        }
      }
    }
  }

  @objc public func products(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(ProductsArgs.self)
    Task {
      do {
        let found = try await Product.products(for: args.ids)
        let list = found
          .sorted { $0.price < $1.price }
          .map {
            TipProduct(
              id: $0.id, displayName: $0.displayName, description: $0.description,
              displayPrice: $0.displayPrice, price: NSDecimalNumber(decimal: $0.price).doubleValue)
          }
        invoke.resolve(ProductsResponse(products: list))
      } catch {
        invoke.reject(error.localizedDescription)
      }
    }
  }

  @objc public func purchase(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(PurchaseArgs.self)
    Task {
      do {
        guard let product = try await Product.products(for: [args.id]).first else {
          invoke.reject("That tip isn't available right now.")
          return
        }
        switch try await product.purchase() {
        case .success(let verification):
          switch verification {
          case .verified(let transaction):
            await transaction.finish()
            invoke.resolve(PurchaseResponse(status: "purchased"))
          case .unverified(let transaction, _):
            // Paid but couldn't be verified on device; nothing to unlock, so just close it out.
            await transaction.finish()
            invoke.resolve(PurchaseResponse(status: "purchased"))
          }
        case .userCancelled:
          invoke.resolve(PurchaseResponse(status: "cancelled"))
        case .pending:
          invoke.resolve(PurchaseResponse(status: "pending"))
        @unknown default:
          invoke.resolve(PurchaseResponse(status: "cancelled"))
        }
      } catch {
        invoke.reject(error.localizedDescription)
      }
    }
  }
}

@_cdecl("init_plugin_tip_jar")
func initPlugin() -> Plugin {
  return TipJarPlugin()
}
