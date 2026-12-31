# Credits and licenses

[Documentation index](../README.md) · [Fork guide](FORK.md) · [Original Overdrive](OVERDRIVE.md)

## Overdrive

[MyLuxy](https://github.com/MyLuxy) maintains [Overdrive](https://github.com/MyLuxy/overdrive). This fork builds on [version 1.2.0](https://github.com/MyLuxy/overdrive/tree/2c6311ac57a15d1a9ed15577558b1ca894486220). [djoma98](https://github.com/djoma98/overdrive) maintains the fork.

## BlackBox catalog

Thanks to **[D3ATHLY](https://github.com/D3ATHLY)** and the **[BlackBox contributors](https://github.com/D3ATHLY/blackbox/graphs/contributors)** for maintaining the [BlackBox catalog](https://github.com/D3ATHLY/blackbox). Their work makes the sources marked **BB** in Overdrive’s source picker possible.

This fork uses the [BlackBox catalog](https://github.com/D3ATHLY/blackbox/tree/main/catalog) and its native metadata, update feeds and artwork references. The app retains its own UI and provider support.

See the [BlackBox license](https://github.com/D3ATHLY/blackbox/blob/main/LICENSE) and [upstream notices](https://github.com/D3ATHLY/blackbox#license).

## Lab inspiration

Thanks to [JVK3R and Jobee’s Lair](https://github.com/JVK3R/JobeesLair) for inspiring the [experimental features](LAB.md). Overdrive Lab implements these features independently.

## Services

[Debrid-Link](https://debrid-link.com/) and [TorBox](https://torbox.app/) provide the optional account integrations. Each service controls its own plans, quotas and availability. This fork is independent of both providers.

## Upstream acknowledgments

- **[MyLuxy](https://github.com/MyLuxy)**, current maintainer.
- **[ps5-react](https://github.com/half144/ps5-react)**, the framework it runs on.
- **[ShadowMount+](https://github.com/drakmor/ShadowMountPlus)** by drakmor, which installs it.
- **[kstuff](https://github.com/EchoStretch/kstuff-lite)** by EchoStretch, the kernel payload that lets the console run homebrew and the games it installs.
- **[PS5 Homebrew Catalog](https://github.com/darkxex/ps5-homebrew-catalog)** by darkxex, the store API behind the Homebrew section, and every developer listed in it.
- **[QR Code generator](https://github.com/nayuki/QR-Code-generator)** by Project Nayuki (MIT), which draws the QR codes of the phone login; its notice ships in the app as `third_party/qrcodegen-LICENSE.txt`.
- **[akmarwah03](https://github.com/akmarwah03)**, whose pull request inspired the time left and source info in Overdrive Link.

`ps5-react/` is GPL-3.0-or-later and carries its own `LICENSE`, `LICENSE-ATTRIBUTION` and
`NOTICE`. Every dependency notice is copied into `notices/` inside the built app, and
`ps5-react/docs/DEPENDENCIES.md` lists them with their sources.

<sub>Overdrive is an unofficial homebrew project and is not affiliated with or endorsed by Sony
Interactive Entertainment. PlayStation and PS5 are trademarks of Sony Interactive Entertainment.</sub>
