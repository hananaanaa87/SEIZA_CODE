import InputLabel from "@mui/material/InputLabel";
import MenuItem from "@mui/material/MenuItem";
import FormControl from "@mui/material/FormControl";
import Select from "@mui/material/Select";

// 工程を選ぶプルダウン（選択肢はベタ打ち。value はシードの id と同じ番号）
function ProcessSelect(props) {
  return (
    <FormControl sx={{ m: 1, width: 300 }}>
      <InputLabel id="process-label">工程</InputLabel>
      <Select
        labelId="process-label"
        label="工程"
        value={props.value}
        onChange={(e) => props.setProcessId(e.target.value)}
      >
        <MenuItem value={1}>工程1 部品製造</MenuItem>
        <MenuItem value={2}>工程2 加工</MenuItem>
        <MenuItem value={3}>工程3 熱処理</MenuItem>
        <MenuItem value={4}>工程4 表面処理</MenuItem>
        <MenuItem value={5}>工程5 寸法検査</MenuItem>
        <MenuItem value={6}>工程6 出荷検査</MenuItem>
        <MenuItem value={7}>工程7 受入検査</MenuItem>
        <MenuItem value={8}>工程8 組付け</MenuItem>
      </Select>
    </FormControl>
  );
}

export default ProcessSelect;
