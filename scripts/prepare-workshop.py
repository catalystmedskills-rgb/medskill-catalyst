"""Build local outreach review queues. No API calls or message delivery."""
import csv, sys, re, os
from collections import Counter
from pathlib import Path

os.umask(0o077)
source, destination = map(Path, sys.argv[1:])
with source.open(encoding='utf-8-sig',newline='') as f:
    reader=csv.DictReader(f)
    required=set('email phone opted_out paid email_ok whatsapp_ok ads_ok evidence source'.split())
    if required-set(reader.fieldnames or []):
        raise ValueError('Missing columns '+str(required-set(reader.fieldnames or [])))
    contacts=list(reader)

counts=Counter()
def clean(row):
    email=row['email'].strip().lower()
    phone=re.sub(r'\D','',row['phone'])
    if len(phone)==12 and phone.startswith('91'): phone=phone[2:]
    if len(phone)==11 and phone.startswith('0'): phone=phone[1:]
    return (email if re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+',email) else '',
            '+91'+phone if re.fullmatch(r'[6-9]\d{9}',phone) else '')
for row in contacts:
    row['email'],row['phone']=clean(row)
    counts.update(x for x in (row['email'],row['phone']) if x)
destination.mkdir(parents=True,exist_ok=False)
stats=Counter(raw=len(contacts))
for channel in ['email','whatsapp','ads']:
    with (destination/(channel+'-review.csv')).open('x',newline='') as f:
        writer=csv.writer(f)
        writer.writerow(['contact','source'])
        for r in contacts:
            if any(counts[x]>1 for x in (r['email'],r['phone']) if x):continue
            if any(r[x].strip().lower()!='no' for x in ('opted_out','paid')):continue
            if r[channel+'_ok'].strip().lower()!='yes' or not r['evidence'].strip():continue
            contact=r['phone'] if channel=='whatsapp' else r['email']
            if not contact or contact.startswith(('=','-','@','+')) and channel!='whatsapp':continue
            writer.writerow([contact,re.sub('[^a-z0-9_]','_',r['source'].lower())[:60]])
            stats[channel]+=1
stats['held_duplicate_rows']=sum(any(counts[x]>1 for x in (r['email'],r['phone']) if x) for r in contacts)
print(dict(stats))
