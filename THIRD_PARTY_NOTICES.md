# Third-party notices

Parts of this repository may be derived from other projects' source code. Their licences require
the notices below to go with that code, including in the built plugin: the build copies this file
into it.

Code ported from an MIT, BSD or CC0 project gets a section here (the project, its URL, each
derived file by its path and what it follows, then the licence text in a fenced block), and each
derived file starts with `/*! Derived from <repo> (<licence>, <copyright>) */`.
`plugin/notices.test.ts` fails on a file with that header that isn't named here. GPL code, or code
with no licence, is never ported (`.claude/rules/data-licensing.md`).

## hedge-dev/SWA

https://github.com/hedge-dev/SWA (at `f299dd8c`)

- `plugin/sonic-unleashed/addresses.ts` follows the field offsets of `SWA/System/ApplicationDocument.h`
  (`CApplicationDocument::m_pMember`, `CMember::m_spGameParameter`) and
  `SWA/System/GameParameter.h` (`CGameParameter::m_pSaveData` and `m_pStageParameter`), and the game document of
  `SWA/System/GameDocument.h` (`CGameDocument::m_pMember`, `CMember::m_StageName`, and of its
  `ScoreInfo` the `EnemyScore` and `TrickScore`), and the World Map flag's
  distance from the application document's static, where `SWA/Globals.h` puts
  `SGlobals::ms_IsTitleStateMenu` in the title update; and the player's node of
  `SWA/System/MatrixNodeTransform.h` (`CMatrixNodeTransform::m_Transform`, a `CTransform` at
  +0x60) with `Hedgehog/MirageCore/Misc/hhTransform.h`'s layout (the rotation, then the position).

```
# MIT License

Copyright (c) 2025 hedge-dev and contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

- The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

- THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
