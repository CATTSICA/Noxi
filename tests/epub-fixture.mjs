import { zipSync, strToU8 } from 'fflate'
import { readFileSync } from 'node:fs'

export function sampleBook(version = 3, changes = {}) {
  const v3 = version === 3
  const files = {
    mimetype: 'application/epub+zip',
    'META-INF/container.xml': `<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles>
      <rootfile full-path="Book/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
    'Book/package.opf': `<package xmlns="http://www.idpf.org/2007/opf" xmlns:opf="http://www.idpf.org/2007/opf" version="${version}.0">
    <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
      <dc:title>Drumuri și păduri</dc:title>
      <dc:creator opf:role="aut">Ana Radu</dc:creator><dc:creator>Ion Stan</dc:creator>
      <dc:creator id="ed">Editor</dc:creator><meta property="role" refines="#ed">edt</meta>
      <dc:description>&lt;p&gt;Un drum.&lt;/p&gt;&lt;p&gt;O poveste.&lt;/p&gt;</dc:description>
      ${v3 ? '' : '<meta name="cover" content="art"/>'}
    </metadata>
    <manifest>
      <item id="art" href="Images/ilustrație%201.png" media-type="image/png" ${v3 ? 'properties="cover-image"' : ''}/>
      <item id="two" href="Text/two.xhtml" media-type="application/xhtml+xml"/>
      <item id="one" href="Text/one%201.xhtml" media-type="application/xhtml+xml"/>
      ${
        v3
          ? '<item id="nav" properties="nav" href="nav/index.xhtml" media-type="application/xhtml+xml"/>'
          : '<item id="nav" href="nav/toc.ncx" media-type="application/x-dtbncx+xml"/>'
      }
    </manifest><spine ${v3 ? '' : 'toc="nav"'}>${v3 ? '<itemref idref="nav"/>' : ''}<itemref idref="one"/><itemref idref="two"/></spine></package>`,
    'Book/Images/ilustrație 1.png': readFileSync('public/apple.png'),
    'Book/Text/one 1.xhtml': `<html xmlns="http://www.w3.org/1999/xhtml"><body>
    <section id="first"><h1>Începutul</h1><p>Într-o <em>zi</em> de vară.</p>
    <script>throw 1</script><style>body{display:none}</style>
    <p hidden="">Ignore me.</p><div id="next"><p>O cale prin pădure.</p></div></section></body></html>`,
    'Book/Text/two.xhtml': '<html><body><p>Acasă&nbsp;din nou.<br>Cluj.</p></body></html>',
    'Book/nav/index.xhtml': `<html xmlns:epub="http://www.idpf.org/2007/ops"><body>
      <nav epub:type="toc"><ol><li><a href="../Text/one%201.xhtml#first">Începutul</a>
      <ol><li><a href="../Text/one%201.xhtml#next">Pădurea</a></li></ol></li>
      <li><a href="../Text/two.xhtml">Sfârșitul</a></li></ol></nav></body></html>`,
    'Book/nav/toc.ncx': `<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/"><navMap>
      <navPoint><navLabel><text>Începutul</text></navLabel><content src="../Text/one%201.xhtml#first"/>
      <navPoint><navLabel><text>Pădurea</text></navLabel><content src="../Text/one%201.xhtml#next"/></navPoint></navPoint>
      <navPoint><navLabel><text>Sfârșitul</text></navLabel><content src="../Text/two.xhtml"/></navPoint>
      </navMap></ncx>`,
  }
  for (const [path, transform] of Object.entries(changes)) files[path] = transform(files[path])
  return zipSync(
    Object.fromEntries(
      Object.entries(files).map(([k, v]) => [k, typeof v === 'string' ? strToU8(v) : v]),
    ),
  )
}
