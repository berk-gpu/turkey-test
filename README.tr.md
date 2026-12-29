# turkey-test

**Yalnızca Türkçe bilgisayarlarda ortaya çıkan hataları bulur.** [English](README.md)

Türkçede iki ayrı i harfi var: `i / İ` ve `ı / I`. Bu yüzden dili Türkçe olan bir bilgisayarda birçok programlama dili `"TITLE"` metnini `"tıtle"` yapar; başlık arama, enum okuma veya giriş kontrolü bozulur. Geliştiricinin bilgisayarı ve CI İngilizce çalıştığı için hata orada görünmez.

`turkey-test`, var olan testlerini önce İngilizce, sonra Türkçe ayarla çalıştırır ve farkı gösterir. Yalnızca Türkçede bir hata çıkarsa, rastgele bozulan testleri elemek için İngilizceyi bir kez daha çalıştırır.

```console
$ npx github:berk-gpu/turkey-test run --report '**/surefire-reports/*.xml' -- mvn test
...
FAIL: 1 test fails only under the Turkish locale.
  - example.HeadersTest.findsTitle
      expected:<Untitled> but was:<null>
```

Bağımlılığı yoktur, kodunu değiştirmez, yönetici yetkisi istemez.

## GitHub Action

```yaml
- uses: berk-gpu/turkey-test@main
  with:
    run: mvn -B test
    report: '**/surefire-reports/*.xml'
```

`run` verilmezse yalnızca kodu tarar ve PR'a uyarı ekler. Bütün girdiler [İngilizce README](README.md#github-action) içinde.

## Komut satırı

Projen hangi dilde olursa olsun Node.js 20 veya üstü gerekir.

```sh
npx github:berk-gpu/turkey-test run -- npm test     # testleri iki dilde çalıştır
npx github:berk-gpu/turkey-test scan src            # riskli kodu ara
npx github:berk-gpu/turkey-test doctor              # bu makinede neler Türkçeye geçiyor?
```

Çıkış kodları: `0` sorun yok, `1` sorun bulundu, `2` emin olunamadı.

## Hangi diller etkileniyor?

| | Türkçe ayarda ne bozuluyor | Güvenli hali |
| --- | --- | --- |
| Java, Scala, Groovy | `"TITLE".toLowerCase()` → `"tıtle"` | `toLowerCase(Locale.ROOT)` |
| Kotlin | eski `toLowerCase()`, `capitalize()` | `lowercase()` |
| C# / .NET | `ToLower()`, `RegexOptions.IgnoreCase`; `double.Parse("1.5")` → `15` | `ToLowerInvariant()`, `CultureInvariant`, `InvariantCulture` |
| JavaScript | `a.localeCompare(b, undefined, { sensitivity: 'base' })`, `TITLE` ile `title`ı farklı sayar | `'en'` ver |
| Kabuk (bash) | `grep -i title`, `TITLE`ı bulamaz; `${x,,}`; `printf %.1f 1.5` → `1,0` | `LC_ALL=C` |

JavaScript'teki düz `toLowerCase()`, Python'daki `lower()` ve Ruby'deki `downcase` etkilenmez.

## Emin değilse "geçti" demez

Makinede Türkçe dil paketi yoksa programlar sessizce İngilizceye döner; Gradle gibi araçlar da değişmeyen testleri atlar. İki durumda da test hiç çalışmadan yeşil görünebilir. `turkey-test` bunları fark eder ve `INCONCLUSIVE` (belirsiz) der.

## Katkı

Yeni dil desteği ve gerçek projelerde karşılaştığın hatalar çok değerli. Türkçe issue açabilirsin. Ayrıntılar: [CONTRIBUTING.md](CONTRIBUTING.md).
