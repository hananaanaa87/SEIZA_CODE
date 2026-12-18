import InputLabel from "@mui/material/InputLabel";
import MenuItem from "@mui/material/MenuItem";
import FormControl from "@mui/material/FormControl";
import Select from "@mui/material/Select";

// 会社を選ぶプルダウン（選択肢はベタ打ち。value はシードの id と同じ番号）
function CompanySelect(props) {
  return (
    <FormControl sx={{ m: 1, width: 300 }}>
      <InputLabel id="company-label">会社名</InputLabel>
      <Select
        labelId="company-label"
        label="会社名"
        value={props.value}
        onChange={(e) => props.setCompanyId(e.target.value)}
      >
        <MenuItem value={1}>はな部品（架空）</MenuItem>
        <MenuItem value={2}>なあなあ加工（架空）</MenuItem>
        <MenuItem value={3}>おはな熱処理（架空）</MenuItem>
        <MenuItem value={4}>なごし自動車（架空）</MenuItem>
      </Select>
    </FormControl>
  );
}

export default CompanySelect;
