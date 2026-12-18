from app import seed,simulate,handler
import unittest,copy,json
class Checks(unittest.TestCase):
    def test_examples(self):
        s=seed()
        snapshot=copy.deepcopy(s)
        for edits,expected in [({},31),({'close':['K-I']},35),({'close':['K-I','J-I']},None),({'close':['K-I'],'openJ':True},22),({'removeTeam':'Alpha'},37),({'people':11},None)]:
            p=simulate(s,edits)['plans']
            self.assertEqual(p[0]['minutes'] if p else None,expected)
        self.assertEqual(s,snapshot)
    def test_excluded(self):
        for p in simulate(seed(),{'close':['K-I']})['plans']:
            self.assertFalse(any({a,b}=={'I','K'} for a,b in zip(p['path'],p['path'][1:])))
    def test_bad_input(self):
        for e in [{'close':['fake']},{'people':True},{'people':-1},{'approve':True}]:
            self.assertEqual(handler(dict(rawPath='/simulate',body=json.dumps(e)),None)['statusCode'],400)
if __name__=='__main__': unittest.main()
