# Firmware Management Guide

## Supported Models

VVX 250, VVX 350, VVX 450, VVX 501, VVX 601

Download firmware from the Poly Support Portal. Look for UC Software (UCS) releases in `.ld` format.

## Uploading Firmware

### Via UI
1. Go to **Firmware** → **Upload Firmware**
2. Select **Model**, enter **Version** (e.g. `6.4.3.1513`)
3. Choose the `.ld` firmware file
4. Click **Upload**

### Via API
```bash
curl -X POST https://provision.yourcompany.com/api/v1/firmware/upload \
  -H "Authorization: Bearer $TOKEN" \
  -F "model=VVX450" \
  -F "version=6.4.3.1513" \
  -F "file=@UCS_VVX450_6.4.3.1513.ld"
```

Files are stored in `./data/firmware/{model}/` with automatic SHA256 verification.

## Assigning Firmware to Phones

1. **Phones** → edit phone → **Firmware Tab** → select version → **Save**

Or bulk assign: **Firmware** → select entry → **Assign to Phones** → select phones.

## Triggering Upgrades via TR-069

If the phone has a linked ACS device:
1. **Phones** → edit phone → **ACS Status Tab** → **Upgrade Firmware**

This sends a TR-069 Download task. The phone downloads and installs on its next session.

## Checking Current Firmware Version

The ACS Status tab shows the current software version reported by GenieACS.

## Firmware Naming Convention

```
UCS_{model}_{version}.ld
```
Example: `UCS_VVX_Business_Media_Phones_6.4.3.1513.ld`
