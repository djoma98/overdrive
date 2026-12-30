import unittest
from blackbox import live_item, mirror_key


class ImportTests(unittest.TestCase):
    def test_badge_and_size(self):
        row = dict(name='Game · v01.000 - Viki', url='https://vikingfile.com/f/example123')
        item = live_item(row, 'PPSA00001')
        self.assertEqual(item['source'], 'blackbox-extra')
        self.assertEqual(item['version'], '01.000')
        self.assertIsNone(item['sizeBytes'])
        for bad in [dict(kind='unknown'), dict(name='Game · 01.000 GB'), dict(name='v01.001 patch'),
                    dict(name='v01.000 + v01.003'), dict(name='Base'), dict(url='https://localhost/f/demo'),
                    dict(url=row['url']+'?token=x'), dict(url='https://other.org/f/example123')]:
            self.assertIsNone(live_item({**row, **bad}, 'PPSA00001'))

    def test_addons(self):
        for kind in ('dlc','backport','fix'):
            row=dict(kind=kind,name=kind.upper(),url='https://vikingfile.com/f/example123')
            result=live_item(row,'PPSA00001')
            self.assertEqual(result['category'],kind)
            self.assertTrue(result['bbAddon'])
            self.assertEqual(result['version'],'')
            for bad in [dict(name='PPSA99999 DLC'),dict(name='DLC Part 2'),dict(url='http://localhost/test')]:
                self.assertIsNone(live_item({**row,**bad},'PPSA00001'))

    def test_alias(self):
        self.assertEqual(mirror_key('https://vikingfile.com/f/demo'),
                         mirror_key('https://vik1ngfile.site/f/demo/#title'))


if __name__ == '__main__':
    unittest.main()
